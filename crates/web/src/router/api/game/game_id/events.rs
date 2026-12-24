//! Read-only, game-authenticated SSE feed for external clients.

use std::{convert::Infallible, sync::Arc};

use axum::{
    extract::State,
    http::{HeaderMap, header::AUTHORIZATION},
    response::{IntoResponse, Sse, sse::Event as SseEvent},
};
use cds_db::game::{EventConfig, find_event_config};
use cds_event::{EventError, HEARTBEAT_INTERVAL, types::EventPayload};
use futures_util::StreamExt as _;
use serde::Deserialize;
use serde_json::json;
use tokio::time::{Instant, MissedTickBehavior, interval_at};
use tracing::warn;
use utoipa_axum::{router::OpenApiRouter, routes};

use crate::{
    extract::{Extension, Path, Query},
    middleware::auth::parse_bearer,
    traits::{AppState, AuthPrincipal, WebError},
    util::{crypto::verify_access_token, event::visible},
};

pub fn router() -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::new().routes(routes!(get_events))
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
#[serde(deny_unknown_fields)]
struct GetEventsRequest {
    /// Optional display name. Multiple clients may share a name.
    client: Option<String>,
    /// Comma-separated event names. Omit to receive every visible event.
    types: Option<String>,
}

fn parse_types(value: Option<&str>) -> Result<Option<Vec<String>>, WebError> {
    let Some(value) = value else { return Ok(None) };
    let mut types = Vec::new();
    for kind in value.split(',').map(str::trim) {
        if !EventPayload::KINDS.contains(&kind) {
            return Err(WebError::BadRequest(json!("invalid_event_type")));
        }
        if !types.iter().any(|item| item == kind) {
            types.push(kind.to_owned());
        }
    }
    Ok(Some(types))
}

/// Keep only the verified digest for subsequent checks. Never grant a session
/// or user privileges to a holder of the game credential.
fn authenticate(config: Option<EventConfig>, headers: &HeaderMap) -> Result<String, WebError> {
    let unauthorized = || WebError::Unauthorized(json!("unauthorized"));
    let token = headers
        .get(AUTHORIZATION)
        .and_then(parse_bearer)
        .ok_or_else(unauthorized)?;
    let secret = token.strip_prefix("cds_evt_").ok_or_else(unauthorized)?;
    let config = config.ok_or_else(unauthorized)?;
    let digest = config
        .event_token_hash
        .filter(|hash| verify_access_token(secret, hash))
        .ok_or_else(unauthorized)?;
    if !config.enabled {
        return Err(WebError::Forbidden(json!("game_disabled")));
    }
    Ok(digest)
}

async fn authorized(s: &AppState, game_id: i64, digest: &str) -> Option<EventConfig> {
    find_event_config(&s.db.conn, game_id)
        .await
        .inspect_err(|error| warn!(game_id, ?error, "event access check failed"))
        .ok()
        .flatten()
        .filter(|config| config.enabled && config.event_token_hash.as_deref() == Some(digest))
}

/// Stream a game's public events using the game-specific Bearer token.
/// Supply Last-Event-ID to resume from the next retained event.
#[utoipa::path(
    get,
    path = "/games/{game_id}/events",
    tag = "game",
    params(
        ("game_id" = i64, Path, description = "Game id"),
        ("Last-Event-ID" = Option<String>, Header, description = "Last processed SSE cursor"),
        GetEventsRequest,
    ),
    responses(
        (status = 200, description = "Game event stream", content_type = "text/event-stream"),
        (status = 400, description = "Invalid filter or cursor"),
        (status = 401, description = "Invalid event token"),
        (status = 403, description = "Game disabled"),
        (status = 410, description = "Cursor expired"),
        (status = 429, description = "Too many connections"),
        (status = 503, description = "Event service unavailable"),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_events"))]
async fn get_events(
    State(s): State<Arc<AppState>>,
    Extension(principal): Extension<AuthPrincipal>,
    Extension(request_span): Extension<tracing::Span>,
    Path(game_id): Path<i64>,
    Query(params): Query<GetEventsRequest>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, WebError> {
    let digest = authenticate(find_event_config(&s.db.conn, game_id).await?, &headers)?;
    request_span.record("auth_method", "game_event_token");
    if params.client.as_ref().is_some_and(|name| {
        name.trim().is_empty() || name.chars().count() > 64 || name.chars().any(char::is_control)
    }) {
        return Err(WebError::BadRequest(json!("invalid_event_client")));
    }
    let client = params.client.map(|name| name.trim().to_owned());
    let types = parse_types(params.types.as_deref())?;
    let cursor = headers
        .get("last-event-id")
        .map(|value| value.to_str())
        .transpose()
        .map_err(|_| EventError::InvalidCursor)?;
    let lease = s
        .event
        .register(game_id, client, principal.client_ip, types.clone())
        .await?;
    let changes = s.event.changes(game_id).await?;
    let events = s.event.subscribe(game_id, cursor).await?;
    // Close the race between initial verification and subscribing to
    // revocations.
    if authorized(&s, game_id, &digest).await.is_none() {
        return Err(WebError::Unauthorized(json!("unauthorized")));
    }

    let stream = async_stream::stream! {
        tokio::pin!(changes, events);
        let mut ticks = interval_at(Instant::now() + HEARTBEAT_INTERVAL, HEARTBEAT_INTERVAL);
        ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
        yield Ok::<_, Infallible>(SseEvent::default().comment("connected"));
        loop {
            tokio::select! {
                biased;
                _ = ticks.tick() => {
                    if authorized(&s, game_id, &digest).await.is_none() {
                        break;
                    }
                    if let Err(error) = lease.renew().await {
                        warn!(game_id, ?error, "failed to renew event connection");
                        break;
                    }
                    yield Ok(SseEvent::default().comment("keep-alive"));
                }
                changed = changes.next() => {
                    if changed.is_none() || authorized(&s, game_id, &digest).await.is_none() {
                        break;
                    }
                }
                item = events.next() => {
                    let (cursor, event) = match item {
                        Some(Ok(value)) => value,
                        Some(Err(error)) => {
                            warn!(game_id, ?error, "game event stream interrupted");
                            break;
                        }
                        None => break,
                    };
                    let kind = event.payload.kind();
                    if types.as_ref().is_some_and(|filter| !filter.iter().any(|name| name == kind)) {
                        continue;
                    }
                    let Some(config) = authorized(&s, game_id, &digest).await else { break };
                    match visible(&s.db, &config, &event).await {
                        Ok(true) => {}
                        Ok(false) => continue,
                        Err(error) => {
                            warn!(game_id, ?error, "game event visibility check failed");
                            break;
                        }
                    }
                    let Ok(frame) = SseEvent::default().id(cursor).event(kind).json_data(event) else {
                        warn!(game_id, "failed to serialize game event");
                        break;
                    };
                    yield Ok(frame);
                }
            }
        }
    };
    Ok((
        [
            ("cache-control", "no-cache, no-transform"),
            ("x-accel-buffering", "no"),
        ],
        Sse::new(stream),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explicit_filters_are_validated_and_deduplicated() {
        assert_eq!(parse_types(None).unwrap(), None);
        assert_eq!(
            parse_types(Some("game.paused, game.paused,notice.updated")).unwrap(),
            Some(vec!["game.paused".to_owned(), "notice.updated".to_owned()])
        );
        for invalid in ["", "game.paused,", "team.banned", "*"] {
            assert!(parse_types(Some(invalid)).is_err());
        }
    }

    #[test]
    fn requires_the_correct_game_secret_and_an_enabled_game() {
        let config = |enabled| EventConfig {
            enabled,
            event_token_hash: Some(crate::util::crypto::hash_access_token("example")),
            paused: false,
            blacked_out: false,
            started_at: time::OffsetDateTime::UNIX_EPOCH,
            ended_at: time::OffsetDateTime::UNIX_EPOCH,
        };
        let mut headers = HeaderMap::new();
        for token in [
            "Bearer cds_pat_example",
            "Bearer cds_evt_wrong",
            "Basic cds_evt_example",
        ] {
            headers.insert(AUTHORIZATION, token.parse().unwrap());
            assert!(matches!(
                authenticate(Some(config(true)), &headers),
                Err(WebError::Unauthorized(_))
            ));
        }
        headers.insert(AUTHORIZATION, "Bearer cds_evt_example".parse().unwrap());
        assert!(authenticate(Some(config(true)), &headers).is_ok());
        assert!(matches!(
            authenticate(Some(config(false)), &headers),
            Err(WebError::Forbidden(_))
        ));
        assert!(matches!(
            authenticate(None, &headers),
            Err(WebError::Unauthorized(_))
        ));
    }
}
