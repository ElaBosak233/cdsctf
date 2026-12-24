//! Compare public podiums across *score* epochs, including administrative score
//! changes, late judges and disqualifications. Checker completion order is not
//! a source of rank information.

use std::{collections::BTreeMap, time::Duration};

use cds_cache::{
    Cache,
    redis::{self, AsyncCommands as _},
};
use cds_db::{
    DB,
    sea_orm::{self, DbBackend, FromQueryResult, Statement},
    team::State,
};
use cds_event::{
    EventManager,
    types::{Challenge, Event, EventPayload, Team},
};
use cds_score::{GameScoreSnapshot, Score};
use serde::{Deserialize, Serialize};
use tracing::warn;

#[derive(Deserialize, Serialize)]
struct Podium {
    challenge: Challenge,
    teams: Vec<Team>,
}

type Podiums = BTreeMap<i64, Podium>;

/// Fetch just the public labels for the score engine's top three submission
/// IDs. The LEFT JOIN also returns newly empty podiums after revocation.
async fn load(db: &DB, game_id: i64, snapshot: &GameScoreSnapshot) -> anyhow::Result<Podiums> {
    #[derive(FromQueryResult)]
    struct Row {
        challenge_id: i64,
        title: String,
        category: i32,
        team_id: Option<i64>,
        name: Option<String>,
    }

    let ids: Vec<_> = snapshot
        .challenges
        .values()
        .flat_map(|score| score.blood_submission_ids.iter().copied())
        .collect();
    let rows = Row::find_by_statement(Statement::from_sql_and_values(
        DbBackend::Postgres,
        r#"
            WITH ranked AS (
                SELECT s.challenge_id, t.id AS team_id, t.name, x.ord
                FROM unnest($2::bigint[]) WITH ORDINALITY AS x(id, ord)
                JOIN submissions s ON s.id = x.id AND s.game_id = $1
                JOIN teams t ON t.id = s.team_id AND t.game_id = s.game_id
                WHERE s.status = 'correct' AND t.state = $3
            )
            SELECT c.id AS challenge_id, c.title, c.category, r.team_id, r.name
            FROM games g
            JOIN game_challenges gc ON gc.game_id = g.id
            JOIN challenges c ON c.id = gc.challenge_id
            LEFT JOIN ranked r ON r.challenge_id = c.id
            WHERE g.id = $1 AND g.enabled AND g.event_token_hash IS NOT NULL
              AND NOT g.blacked_out AND NOT g.paused AND g.started_at <= CURRENT_TIMESTAMP
              AND gc.enabled AND c.deleted_at IS NULL
            ORDER BY c.id, r.ord
        "#,
        [game_id.into(), ids.into(), (State::Passed as i32).into()],
    ))
    .all(&db.conn)
    .await?;

    let mut podiums = Podiums::new();
    for row in rows {
        let podium = podiums.entry(row.challenge_id).or_insert_with(|| Podium {
            challenge: Challenge {
                id: row.challenge_id,
                title: row.title,
                category: row.category,
            },
            teams: vec![],
        });
        if let (Some(id), Some(name)) = (row.team_id, row.name) {
            podium.teams.push(Team { id, name });
        }
    }
    Ok(podiums)
}

fn changes(previous: &Podiums, current: &Podiums) -> Vec<EventPayload> {
    let mut changes = Vec::new();
    // Never publish information about a challenge which is no longer visible.
    for (id, podium) in current {
        for index in 0..3 {
            let old = previous.get(id).and_then(|p| p.teams.get(index));
            let new = podium.teams.get(index);
            if old.map(|t| t.id) != new.map(|t| t.id) {
                changes.push(EventPayload::BloodChanged {
                    challenge: podium.challenge.clone(),
                    rank: index as i64 + 1,
                    previous_team: old.cloned(),
                    team: new.cloned(),
                });
            }
        }
    }
    changes
}

// Only the worker replacing the exact epoch it observed may publish changes.
// A concurrent reset (e.g. enabling blackout) also invalidates this comparison.
// No predecessor means a silent initialization, never replay historical solves.
const REPLACE: &str = r#"
local ver = redis.call('HGET', KEYS[1], 'ver') or ''
if ver ~= ARGV[1] then return false end
local old = redis.call('HGET', KEYS[1], 'data')
redis.call('HSET', KEYS[1], 'ver', ARGV[2], 'data', ARGV[3])
redis.call('EXPIRE', KEYS[1], 86400)
return old
"#;

async fn replace(
    cache: &Cache,
    key: &str,
    prior: Option<u64>,
    version: u64,
    current: &Podiums,
) -> anyhow::Result<Option<Podiums>> {
    let previous: Option<Vec<u8>> = redis::Script::new(REPLACE)
        .key(key)
        .arg(prior.map(|v| v.to_string()).unwrap_or_default())
        .arg(version)
        .arg(serde_json::to_vec(current)?)
        .invoke_async(&mut cache.connection())
        .await?;
    Ok(previous
        .as_deref()
        .map(serde_json::from_slice)
        .transpose()?)
}

pub(super) async fn refresh(
    db: &DB,
    score: &Score,
    cache: &Cache,
    game_id: i64,
    event: Option<&EventManager>,
) -> anyhow::Result<()> {
    let key = cache.key(format!("{{{game_id}}}:blood"));
    let mut conn = cache.connection();
    let prior: Option<u64> = conn.hget(&key, "ver").await?;
    // On the checker path, do no more than a single HGET in the warm case.
    if event.is_none()
        && (prior.is_some()
            || !cds_db::game::find_event_config(&db.conn, game_id)
                .await?
                .is_some_and(|g| {
                    g.enabled && g.event_token_hash.is_some() && !g.blacked_out && !g.paused
                }))
    {
        return Ok(());
    }
    let epoch = score.read_epoch(game_id).await?;
    if prior.is_some_and(|v| v >= epoch) {
        return Ok(());
    }

    let snapshot = score.snapshot(game_id).await?;
    // A competing rebuild can deliberately serve stale data. Let the next
    // observation try again rather than comparing it as the new epoch.
    if snapshot.version < epoch {
        return Ok(());
    }
    let current = load(db, game_id, &snapshot).await?;
    // If a team or submission disappeared during hydration, do not promote
    // another team to an incorrect rank. Unrelated newer solves are fine:
    // requiring a completely idle epoch could starve a busy competition.
    if current.iter().any(|(id, podium)| {
        snapshot
            .challenges
            .get(id)
            .is_some_and(|entry| entry.blood_submission_ids.len() != podium.teams.len())
    }) {
        return Ok(());
    }
    let previous = replace(cache, &key, prior, snapshot.version, &current).await?;
    if let (Some(event), Some(previous)) = (event, previous) {
        for payload in changes(&previous, &current) {
            if let Err(error) = event.push(Event::new(game_id, payload)).await {
                warn!(game_id, ?error, "could not publish blood change");
            }
        }
    }
    Ok(())
}

pub(crate) async fn seed_blood(db: &DB, score: &Score, cache: &Cache, game_id: i64) {
    let seed = refresh(db, score, cache, game_id, None);
    match tokio::time::timeout(Duration::from_millis(500), seed).await {
        Ok(Ok(())) => {}
        Ok(Err(error)) => warn!(game_id, ?error, "could not seed blood baseline"),
        Err(_) => warn!(game_id, "seeding blood baseline timed out"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn podium(ids: &[i64]) -> Podiums {
        let challenge = Challenge {
            id: 10,
            title: "Test".into(),
            category: 1,
        };
        let teams = ids
            .iter()
            .map(|&id| Team {
                id,
                name: format!("Team {id}"),
            })
            .collect();
        BTreeMap::from([(challenge.id, Podium { challenge, teams })])
    }

    #[test]
    fn tracks_the_first_solve_late_judgement_and_revocations() {
        let diff = |before: &[i64], after: &[i64]| {
            changes(&podium(before), &podium(after))
                .into_iter()
                .map(|payload| {
                    let EventPayload::BloodChanged {
                        rank,
                        previous_team,
                        team,
                        ..
                    } = payload
                    else {
                        panic!("unexpected payload")
                    };
                    (rank, previous_team.map(|t| t.id), team.map(|t| t.id))
                })
                .collect::<Vec<_>>()
        };
        assert_eq!(diff(&[], &[1]), [(1, None, Some(1))]);
        assert_eq!(
            diff(&[2, 3, 4], &[1, 2, 3]),
            [
                (1, Some(2), Some(1)),
                (2, Some(3), Some(2)),
                (3, Some(4), Some(3)),
            ]
        );
        assert_eq!(
            diff(&[1, 2], &[2]),
            [(1, Some(1), Some(2)), (2, Some(2), None)]
        );
    }

    #[test]
    fn no_notification_for_renamed_teams_or_withdrawn_challenges() {
        let previous = podium(&[1]);
        let mut current = podium(&[1]);
        current.get_mut(&10).unwrap().teams[0].name = "New name".to_owned();
        assert!(changes(&previous, &current).is_empty());
        assert!(changes(&previous, &Podiums::new()).is_empty());
    }

    #[tokio::test]
    #[ignore = "requires CDSCTF_TEST_CACHE_URL pointing to isolated Valkey"]
    async fn baseline_is_silent_and_only_one_comparison_wins() {
        let cache = super::super::tests::test_cache().await;
        let key = cache.key("{42}:blood");
        assert!(
            replace(&cache, &key, None, 0, &podium(&[1]))
                .await
                .unwrap()
                .is_none()
        );
        let updated = podium(&[1, 2]);
        let (a, b) = tokio::join!(
            replace(&cache, &key, Some(0), 1, &updated),
            replace(&cache, &key, Some(0), 1, &updated)
        );
        let winners = [a.unwrap(), b.unwrap()]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>();
        assert_eq!(winners.len(), 1);
        assert_eq!(changes(&winners[0], &updated).len(), 1);
        cache.delete("{42}:blood").await.unwrap();
        assert!(
            replace(&cache, &key, Some(1), 2, &updated)
                .await
                .unwrap()
                .is_none()
        );
        assert!(!cache.exists("{42}:blood").await.unwrap());
    }
}
