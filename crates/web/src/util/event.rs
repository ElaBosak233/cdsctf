//! Visibility and post-commit publication for the external game feed.

use cds_db::{AdminGameNoticeView, GameChallengeView, game::EventConfig};
use cds_event::types::{Challenge, Event, EventPayload, Notice};
use time::OffsetDateTime;
use tracing::warn;

use crate::traits::AppState;

/// Recheck mutable visibility at delivery time, including during replay. In
/// particular, a deleted or superseded notice must not reappear on reconnect.
pub async fn visible(
    db: &cds_db::DB,
    config: &EventConfig,
    event: &Event,
) -> Result<bool, cds_db::DbError> {
    use EventPayload::*;

    let now = OffsetDateTime::now_utc();
    if !config.enabled || now < config.started_at {
        return Ok(false);
    }
    let challenge_id = match &event.payload {
        GameStarted { .. }
        | GameFrozen { .. }
        | GameEnded { .. }
        | GamePaused { .. }
        | GameResumed { .. } => return Ok(true),
        NoticeDeleted { .. } => return Ok(now <= config.ended_at),
        NoticePublished { notice } | NoticeUpdated { notice } => {
            if now > config.ended_at {
                return Ok(false);
            }
            let current =
                cds_db::game_notice::find_model_by_id(&db.conn, notice.id, event.game_id).await?;
            if !current.is_some_and(|row| row.updated_at == notice.updated_at) {
                return Ok(false);
            }
            notice.challenge_id
        }
        ChallengeWithdrawn { .. } => return Ok(!config.paused),
        ChallengeReleased { challenge } | ChallengeUpdated { challenge } => {
            if config.paused {
                return Ok(false);
            }
            Some(challenge.id)
        }
        SubmissionCorrect { challenge, .. } | BloodChanged { challenge, .. } => {
            if config.blacked_out || config.paused {
                return Ok(false);
            }
            Some(challenge.id)
        }
    };
    match challenge_id {
        Some(id) => cds_db::game_challenge::is_enabled(&db.conn, event.game_id, id).await,
        None => Ok(true),
    }
}

/// An event transport failure cannot undo an already committed admin action.
pub async fn publish(state: &AppState, game_id: i64, payload: EventPayload) {
    let event = Event::new(game_id, payload);
    let result: anyhow::Result<()> = async {
        let Some(config) = cds_db::game::find_event_config(&state.db.conn, game_id).await? else {
            return Ok(());
        };
        if config.event_token_hash.is_some()
            && event.occurred_at <= config.ended_at
            && visible(&state.db, &config, &event).await?
        {
            state.event.push(event).await?;
        }
        Ok(())
    }
    .await;
    if let Err(error) = result {
        warn!(game_id, ?error, "failed to publish game event");
    }
}

pub async fn publish_notice(state: &AppState, row: &AdminGameNoticeView, created: bool) {
    let notice = Notice {
        id: row.id,
        challenge_id: row.challenge_id,
        title: row.title.clone(),
        content: row.content.clone(),
        updated_at: row.updated_at,
    };
    let payload = if created {
        EventPayload::NoticePublished { notice }
    } else {
        EventPayload::NoticeUpdated { notice }
    };
    publish(state, row.game_id, payload).await;
}

/// Emit exactly one change for an enabled binding, including inserts and
/// deletes.
pub async fn publish_challenge(
    state: &AppState,
    previous: Option<&GameChallengeView>,
    current: Option<&GameChallengeView>,
) {
    let (before, after) = (
        previous.filter(|c| c.enabled),
        current.filter(|c| c.enabled),
    );
    let Some(row) = after.or(before) else { return };
    let challenge = Challenge {
        id: row.challenge_id,
        title: row.challenge_title.clone(),
        category: row.challenge_category,
    };
    let payload = match (before, after) {
        (None, Some(_)) => EventPayload::ChallengeReleased { challenge },
        (Some(_), None) => {
            // A catalog deletion already withdrew the challenge from all games.
            // Cleaning up the surviving binding must not disclose its old
            // title.
            match cds_db::challenge::exists(&state.db.conn, challenge.id).await {
                Ok(true) => EventPayload::ChallengeWithdrawn { challenge },
                Ok(false) => return,
                Err(error) => {
                    warn!(
                        challenge_id = challenge.id,
                        ?error,
                        "failed to check challenge visibility"
                    );
                    return;
                }
            }
        }
        (Some(old), Some(new)) if old != new => EventPayload::ChallengeUpdated { challenge },
        _ => return,
    };
    publish(state, row.game_id, payload).await;
}

/// A single edit to the challenge catalog can affect more than one live game.
pub async fn publish_challenge_edit(
    state: &AppState,
    row: &cds_db::ChallengeDetail,
    withdrawn: bool,
) {
    let games = match cds_db::game_challenge::event_game_ids(&state.db.conn, row.id).await {
        Ok(ids) => ids,
        Err(error) => {
            warn!(
                challenge_id = row.id,
                ?error,
                "failed to load subscribed games"
            );
            return;
        }
    };
    for game_id in games {
        let challenge = Challenge {
            id: row.id,
            title: row.title.clone(),
            category: row.category,
        };
        let payload = if withdrawn {
            EventPayload::ChallengeWithdrawn { challenge }
        } else {
            EventPayload::ChallengeUpdated { challenge }
        };
        publish(state, game_id, payload).await;
    }
}

/// Discard any stale blood baseline across a pause or blackout.
pub async fn configuration_changed(state: &AppState, game_id: i64, disabled: bool) {
    let cache = state.cache.scoped("event");
    if disabled && let Err(error) = cache.delete(format!("{{{game_id}}}:clock")).await {
        warn!(game_id, ?error, "failed to clear game event clock");
    }
    if let Err(error) = cache.delete(format!("{{{game_id}}}:blood")).await {
        warn!(game_id, ?error, "failed to clear game blood baseline");
    }
    notify_changed(state, game_id).await;
}

/// Wake connections immediately. The heartbeat also rechecks PostgreSQL if
/// the notification is lost.
pub async fn notify_changed(state: &AppState, game_id: i64) {
    if let Err(error) = state.event.notify_changed(game_id).await {
        warn!(game_id, ?error, "failed to notify game event subscribers");
    }
}
