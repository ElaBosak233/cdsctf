//! Game management controls for the external event feed.

use std::sync::Arc;

use axum::{Json, extract::State, http::header, response::IntoResponse};
use cds_event::Connection;
use serde::Serialize;
use serde_json::json;
use utoipa_axum::{router::OpenApiRouter, routes};

use crate::{
    extract::Path,
    traits::{AppState, EmptyJson, WebError},
    util::{crypto, event},
};

pub fn router() -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::new()
        .routes(routes!(get_event_status))
        .routes(routes!(rotate_event_token, revoke_event_token))
}

#[derive(Serialize, utoipa::ToSchema)]
struct EventStatus {
    configured: bool,
    available: bool,
    /// Null means the registry is unavailable, not that everyone disconnected.
    connections: Option<Vec<Connection>>,
}

#[derive(Serialize, utoipa::ToSchema)]
struct IssuedToken {
    token: String,
}

/// Lists connections across all API instances. No token material is returned.
#[utoipa::path(
    get, path = "/", tag = "management-game",
    params(("game_id" = i64, Path, description = "Game id")),
    responses((status = 200, description = "Event feed status", body = EventStatus))
)]
#[tracing::instrument(skip_all, fields(handler = "get_event_status"))]
async fn get_event_status(
    State(s): State<Arc<AppState>>,
    Path(game_id): Path<i64>,
) -> Result<Json<EventStatus>, WebError> {
    let config = cds_db::game::find_event_config(&s.db.conn, game_id)
        .await?
        .ok_or_else(|| WebError::NotFound(json!("game_not_found")))?;
    let configured = config.event_token_hash.is_some();
    let connections = s
        .event
        .connections(game_id)
        .await
        .inspect_err(|error| tracing::warn!(game_id, ?error, "event registry unavailable"))
        .ok();
    Ok(Json(EventStatus {
        configured,
        available: configured && config.enabled,
        connections,
    }))
}

/// Issue a new shared credential and invalidate the previous one.
#[utoipa::path(
    post, path = "/token", tag = "management-game",
    params(("game_id" = i64, Path, description = "Game id")),
    responses((status = 200, description = "One-time token", body = IssuedToken))
)]
#[tracing::instrument(skip_all, fields(handler = "rotate_event_token"))]
async fn rotate_event_token(
    State(s): State<Arc<AppState>>,
    Path(game_id): Path<i64>,
) -> Result<impl IntoResponse, WebError> {
    let secret = nanoid::nanoid!(48);
    cds_db::game::set_event_token(
        &s.db.conn,
        game_id,
        Some(crypto::hash_access_token(&secret)),
    )
    .await?;
    event::notify_changed(&s, game_id).await;
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(IssuedToken {
            token: format!("cds_evt_{secret}"),
        }),
    ))
}

/// Disable event delivery for a game.
#[utoipa::path(
    delete, path = "/token", tag = "management-game",
    params(("game_id" = i64, Path, description = "Game id")),
    responses((status = 200, description = "Disabled", body = EmptyJson))
)]
#[tracing::instrument(skip_all, fields(handler = "revoke_event_token"))]
async fn revoke_event_token(
    State(s): State<Arc<AppState>>,
    Path(game_id): Path<i64>,
) -> Result<Json<EmptyJson>, WebError> {
    cds_db::game::set_event_token(&s.db.conn, game_id, None).await?;
    event::configuration_changed(&s, game_id, true).await;
    Ok(Json(EmptyJson::default()))
}
