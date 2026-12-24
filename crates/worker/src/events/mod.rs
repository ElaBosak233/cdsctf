//! Publish only game-scoped, public projections. Event delivery is best effort
//! and never changes the outcome of a committed submission.

mod blood;

use std::time::Duration;

pub(super) use blood::seed_blood;
use cds_cache::{Cache, redis};
use cds_db::{
    DB,
    sea_orm::{self, DbBackend, FromQueryResult, Statement},
    submission::ClaimedSubmission,
    team::State,
};
use cds_event::{
    EventManager,
    types::{Challenge, Event, EventPayload, Team},
};
use cds_score::Score;
use futures_util::{StreamExt as _, stream};
use time::OffsetDateTime;
use tracing::warn;

/// Recheck visibility and claim generation after the verdict commits. In
/// particular a requeued, hidden or withdrawn solve must not reach a bot.
pub(super) async fn correct(
    db: &DB,
    event: &EventManager,
    game_id: i64,
    submission: &ClaimedSubmission,
) -> anyhow::Result<()> {
    #[derive(FromQueryResult)]
    struct Solve {
        team_id: i64,
        name: String,
        title: String,
        category: i32,
    }

    let solve = Solve::find_by_statement(Statement::from_sql_and_values(
        DbBackend::Postgres,
        r#"
            SELECT t.id AS team_id, t.name, c.title, c.category
            FROM submissions s
            JOIN games g ON g.id = s.game_id
            JOIN teams t ON t.id = s.team_id AND t.game_id = g.id
            JOIN game_challenges gc ON gc.game_id = g.id AND gc.challenge_id = s.challenge_id
            JOIN challenges c ON c.id = gc.challenge_id
            WHERE s.id = $1 AND s.claims = $2 AND s.status = 'correct'
              AND g.id = $3 AND g.enabled AND g.event_token_hash IS NOT NULL
              AND NOT g.blacked_out AND NOT g.paused AND g.started_at <= CURRENT_TIMESTAMP
              AND t.state = $4 AND gc.enabled AND c.deleted_at IS NULL
        "#,
        [
            submission.id.into(),
            submission.claims.into(),
            game_id.into(),
            (State::Passed as i32).into(),
        ],
    ))
    .one(&db.conn)
    .await?;
    if let Some(solve) = solve {
        let payload = EventPayload::SubmissionCorrect {
            submission_id: submission.id,
            submitted_at: submission.created_at,
            team: Team {
                id: solve.team_id,
                name: solve.name,
            },
            challenge: Challenge {
                id: submission.challenge_id,
                title: solve.title,
                category: solve.category,
            },
        };
        event.push(Event::new(game_id, payload)).await?;
    }
    Ok(())
}

#[derive(FromQueryResult)]
struct Schedule {
    id: i64,
    title: String,
    started_at: OffsetDateTime,
    frozen_at: OffsetDateTime,
    ended_at: OffsetDateTime,
    hide_solves: bool,
    observed_at: OffsetDateTime,
}

impl Schedule {
    /// A half-open interval assigns a boundary to exactly one observation.
    /// If the competition ends at the freeze deadline there is no frozen phase.
    fn transitions(&self, previous: OffsetDateTime) -> Vec<Event> {
        use EventPayload::{GameEnded, GameFrozen, GameStarted};

        let crossed = |at| previous < at && at <= self.observed_at;
        let mut events = vec![];
        let mut record = |at, payload| {
            let mut event = Event::new(self.id, payload);
            event.occurred_at = at;
            events.push(event);
        };
        if crossed(self.started_at) {
            record(
                self.started_at,
                GameStarted {
                    title: self.title.clone(),
                },
            );
        }
        if self.started_at <= self.frozen_at
            && self.frozen_at < self.ended_at
            && crossed(self.frozen_at)
        {
            record(
                self.frozen_at,
                GameFrozen {
                    title: self.title.clone(),
                },
            );
        }
        if crossed(self.ended_at) {
            record(
                self.ended_at,
                GameEnded {
                    title: self.title.clone(),
                },
            );
        }
        events
    }
}

// PostgreSQL supplies a common clock across pods. Coalesce overlapping polls,
// reject late replies and forget the watermark after prolonged downtime. The
// first observation seeds the clock without replaying past transitions.
const ADVANCE_CLOCK: &str = r#"
local prev = redis.call('GET', KEYS[1])
if prev and tonumber(ARGV[1]) - tonumber(prev) < 500000 then
    return -1
end
redis.call('SET', KEYS[1], ARGV[1], 'EX', 60)
if ARGV[2] == '1' then
    redis.call('DEL', KEYS[2])
else
    redis.call('EXPIRE', KEYS[2], 86400)
end
return prev or 0
"#;

async fn advance_clock(cache: &Cache, game: &Schedule) -> redis::RedisResult<i64> {
    redis::Script::new(ADVANCE_CLOCK)
        .key(cache.key(format!("{{{}}}:clock", game.id)))
        .key(cache.key(format!("{{{}}}:blood", game.id)))
        .arg((game.observed_at.unix_timestamp_nanos() / 1000) as i64)
        .arg(u8::from(game.hide_solves))
        .invoke_async(&mut cache.connection())
        .await
}

async fn observe(
    db: &DB,
    score: &Score,
    event: &EventManager,
    cache: &Cache,
    game: &Schedule,
) -> anyhow::Result<()> {
    let previous = advance_clock(cache, game).await?;
    if previous == -1 {
        return Ok(());
    }
    if previous != 0 {
        let previous = OffsetDateTime::from_unix_timestamp_nanos(i128::from(previous) * 1000)?;
        for transition in game.transitions(previous) {
            if let Err(error) = event.push(transition).await {
                warn!(
                    game_id = game.id,
                    ?error,
                    "could not publish game transition"
                );
            }
        }
    }

    if !game.hide_solves && game.observed_at >= game.started_at {
        blood::refresh(db, score, cache, game.id, Some(event)).await?;
    }
    Ok(())
}

async fn tick(db: &DB, score: &Score, event: &EventManager, cache: &Cache) -> anyhow::Result<()> {
    // Observe upcoming matches before kickoff. Keep listening after the end
    // for delayed verdicts and score corrections within the replay window.
    let games = Schedule::find_by_statement(Statement::from_string(
        DbBackend::Postgres,
        r#"
            SELECT id, title, started_at, frozen_at, ended_at, (blacked_out OR paused) AS hide_solves,
                   CURRENT_TIMESTAMP AS observed_at
            FROM games
            WHERE enabled AND event_token_hash IS NOT NULL
              AND started_at <= CURRENT_TIMESTAMP + INTERVAL '1 minute'
              AND ended_at >= CURRENT_TIMESTAMP - INTERVAL '1 day'
        "#,
    ))
    .all(&db.conn)
    .await?;

    stream::iter(games)
        .for_each_concurrent(8, |game| async move {
            if let Err(error) = observe(db, score, event, cache, &game).await {
                warn!(game_id = game.id, ?error, "game event observation failed");
            }
        })
        .await;
    Ok(())
}

pub(super) fn spawn(db: &DB, score: &Score, event: &EventManager, cache: &Cache) {
    let (db, score, event, cache) = (db.clone(), score.clone(), event.clone(), cache.clone());
    tokio::spawn(async move {
        let mut timer = tokio::time::interval(Duration::from_secs(1));
        timer.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            timer.tick().await;
            if let Err(error) = tick(&db, &score, &event, &cache).await {
                warn!(?error, "could not query game schedules");
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(seconds: i64) -> OffsetDateTime {
        OffsetDateTime::from_unix_timestamp(seconds).unwrap()
    }

    fn schedule() -> Schedule {
        Schedule {
            id: 42,
            title: "Game".into(),
            started_at: at(10),
            frozen_at: at(20),
            ended_at: at(30),
            hide_solves: false,
            observed_at: at(30),
        }
    }

    #[test]
    fn transitions_preserve_effective_time_without_replaying_a_boundary() {
        let game = schedule();
        let events = game.transitions(at(9));
        assert_eq!(
            events
                .iter()
                .map(|e| (e.payload.kind(), e.occurred_at))
                .collect::<Vec<_>>(),
            [
                ("game.started", at(10)),
                ("game.frozen", at(20)),
                ("game.ended", at(30))
            ]
        );
        assert_eq!(game.transitions(at(10)).len(), 2);
        assert!(game.transitions(at(30)).is_empty());
    }

    #[test]
    fn changes_to_deadlines_take_effect_and_freeze_at_end_is_not_a_phase() {
        let mut game = schedule();
        game.frozen_at = at(30);
        assert_eq!(game.transitions(at(19)).len(), 1);
        game.ended_at = at(50);
        game.frozen_at = at(40);
        assert!(game.transitions(at(19)).is_empty());
        game.observed_at = at(40);
        assert_eq!(game.transitions(at(30))[0].payload.kind(), "game.frozen");
    }

    pub(super) async fn test_cache() -> Cache {
        let mut env = cds_env::Env::default();
        env.cache.url = std::env::var("CDSCTF_TEST_CACHE_URL").unwrap();
        env.cache.key_prefix = format!(
            "cds-worker-test-{}",
            OffsetDateTime::now_utc().unix_timestamp_nanos()
        );
        cds_cache::init(&env).await.unwrap().scoped("event")
    }

    #[tokio::test]
    #[ignore = "requires CDSCTF_TEST_CACHE_URL pointing to isolated Valkey"]
    async fn only_one_worker_observes_a_boundary_and_blackout_clears_podiums() {
        let cache = test_cache().await;
        let mut game = schedule();
        game.observed_at = at(9);
        assert_eq!(advance_clock(&cache, &game).await.unwrap(), 0);
        cache.set("{42}:blood", 1).await.unwrap();
        game.observed_at = at(10);
        game.hide_solves = true;
        let (a, b) = tokio::join!(advance_clock(&cache, &game), advance_clock(&cache, &game));
        let mut observed = [a.unwrap(), b.unwrap()];
        observed.sort();
        assert_eq!(observed, [-1, 9_000_000]);
        assert!(!cache.exists("{42}:blood").await.unwrap());
        game.observed_at = at(8);
        assert_eq!(advance_clock(&cache, &game).await.unwrap(), -1);
    }
}
