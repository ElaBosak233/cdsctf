//! HTTP routing for `game_id` — Axum router wiring and OpenAPI route
//! registration.

/// Defines the `challenge` submodule (see sibling `*.rs` files).
mod challenge;

/// Defines the `icon` submodule (see sibling `*.rs` files).
mod icon;

mod events;

/// Defines the `notice` submodule (see sibling `*.rs` files).
mod notice;

/// Defines the `poster` submodule (see sibling `*.rs` files).
mod poster;

/// Defines the `team` submodule (see sibling `*.rs` files).
mod team;

/// Defines the game-scoped `user` submodule.
mod user;

use std::sync::Arc;

use axum::{Json, Router, extract::State};
use cds_db::sea_orm::{
    ActiveValue::{Set, Unchanged},
    NotSet,
};
use garde::Validate;
use serde::{Deserialize, Serialize};
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::{
    extract::{Path, VJson},
    router::api::management::game::AdminGameDetailResponse,
    traits::{AppState, EmptyJson, WebError},
};

/// Builds the Axum router fragment for this module.

pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(routes!(get_game).with_state(state.clone()))
        .routes(routes!(update_game).with_state(state.clone()))
        .routes(routes!(delete_game).with_state(state.clone()))
        .routes(routes!(calculate_game).with_state(state.clone()))
        .nest("/events", events::router())
        .nest("/challenges", challenge::router(state.clone()))
        .nest("/teams", team::router(state.clone()))
        .nest("/users", user::router(state.clone()))
        .nest("/notices", notice::router(state.clone()))
        .nest("/icon", icon::router(state.clone()))
        .nest("/poster", poster::router(state.clone()))
}

/// Returns game.
#[utoipa::path(
    get,
    path = "/",
    tag = "management-game",
    params(
        ("game_id" = i64, Path, description = "Game id"),
    ),
    responses(
        (status = 200, description = "Game", body = AdminGameDetailResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_game"))]
pub async fn get_game(
    State(s): State<Arc<AppState>>,
    Path(game_id): Path<i64>,
) -> Result<Json<AdminGameDetailResponse>, WebError> {
    let game = crate::util::loader::prepare_game(&s.db.conn, game_id).await?;
    Ok(Json(AdminGameDetailResponse { game }))
}

#[derive(Clone, Debug, Serialize, Deserialize, Validate, utoipa::ToSchema)]
#[garde(allow_unvalidated)]
pub struct UpdateGameRequest {
    pub title: Option<String>,
    pub sketch: Option<String>,
    pub description: Option<String>,
    pub enabled: Option<bool>,
    pub public: Option<bool>,
    pub paused: Option<bool>,
    pub blacked_out: Option<bool>,
    pub member_limit_min: Option<i64>,
    pub member_limit_max: Option<i64>,
    pub writeup_required: Option<bool>,
    pub timeslots: Option<Vec<cds_db::game::Timeslot>>,
    #[serde(default)]
    #[serde(with = "cds_db::time_format::option")]
    pub started_at: Option<time::OffsetDateTime>,
    #[serde(default)]
    #[serde(with = "cds_db::time_format::option")]
    pub frozen_at: Option<time::OffsetDateTime>,
    #[serde(default)]
    #[serde(with = "cds_db::time_format::option")]
    pub ended_at: Option<time::OffsetDateTime>,
}

/// Updates game.
#[utoipa::path(
    patch,
    path = "/",
    tag = "management-game",
    params(
        ("game_id" = i64, Path, description = "Game id"),
    ),
    request_body = UpdateGameRequest,
    responses(
        (status = 200, description = "Updated game", body = AdminGameDetailResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "update_game"))]
pub async fn update_game(
    State(s): State<Arc<AppState>>,
    Path(game_id): Path<i64>,
    VJson(body): VJson<UpdateGameRequest>,
) -> Result<Json<AdminGameDetailResponse>, WebError> {
    let game = crate::util::loader::prepare_game(&s.db.conn, game_id).await?;

    let (enabled, paused, blacked_out) = (game.enabled, game.paused, game.blacked_out);
    let before = serde_json::json!({"enabled": game.enabled, "public": game.public, "paused": game.paused, "blacked_out": game.blacked_out, "member_limit_min": game.member_limit_min, "member_limit_max": game.member_limit_max, "writeup_required": game.writeup_required, "timeslots": game.timeslots, "started_at": game.started_at, "frozen_at": game.frozen_at, "ended_at": game.ended_at});
    let game = cds_db::game::update::<cds_db::GameDetail>(
        &s.db.conn,
        cds_db::game::ActiveModel {
            id: Unchanged(game.id),
            title: body.title.map_or(NotSet, Set),
            sketch: body.sketch.map_or(NotSet, |v| Set(Some(v))),
            description: body.description.map_or(NotSet, |v| Set(Some(v))),
            enabled: body.enabled.map_or(NotSet, Set),
            public: body.public.map_or(NotSet, Set),
            paused: body.paused.map_or(NotSet, Set),
            blacked_out: body.blacked_out.map_or(NotSet, Set),
            writeup_required: body.writeup_required.map_or(NotSet, Set),

            member_limit_min: body.member_limit_min.map_or(NotSet, Set),
            member_limit_max: body.member_limit_max.map_or(NotSet, Set),

            timeslots: body.timeslots.map_or(NotSet, Set),
            started_at: body.started_at.map_or(NotSet, Set),
            frozen_at: body.frozen_at.map_or(NotSet, Set),
            ended_at: body.ended_at.map_or(NotSet, Set),
            ..Default::default()
        },
    )
    .await?;

    if game.enabled != enabled || game.blacked_out != blacked_out || game.paused != paused {
        crate::util::event::configuration_changed(&s, game_id, !game.enabled).await;
    }
    if game.paused != paused {
        use cds_event::types::EventPayload;
        let title = game.title.clone();
        let payload = if game.paused {
            EventPayload::GamePaused { title }
        } else {
            EventPayload::GameResumed { title }
        };
        crate::util::event::publish(&s, game_id, payload).await;
    }

    tracing::info!(
        resource = "game",
        action = "settings",
        game_id = game.id,
        before = ?before,
        after = %serde_json::json!({"enabled": game.enabled, "public": game.public, "paused": game.paused, "blacked_out": game.blacked_out, "member_limit_min": game.member_limit_min, "member_limit_max": game.member_limit_max, "writeup_required": game.writeup_required, "timeslots": game.timeslots, "started_at": game.started_at, "frozen_at": game.frozen_at, "ended_at": game.ended_at}),
        "resource step completed",
    );
    Ok(Json(AdminGameDetailResponse { game }))
}

/// Deletes game.
#[utoipa::path(
    delete,
    path = "/",
    tag = "management-game",
    params(
        ("game_id" = i64, Path, description = "Game id"),
    ),
    responses(
        (status = 200, description = "Deleted", body = EmptyJson),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "delete_game"))]
pub async fn delete_game(
    State(s): State<Arc<AppState>>,
    Path(game_id): Path<i64>,
) -> Result<Json<EmptyJson>, WebError> {
    let game = crate::util::loader::prepare_game(&s.db.conn, game_id).await?;
    cds_db::game::delete(&s.db.conn, game.id).await?;
    crate::util::event::configuration_changed(&s, game.id, true).await;
    Ok(Json(EmptyJson::default()))
}

/// Recomputes and refreshes a game's CQRS score snapshot for administrators.
#[utoipa::path(
    post,
    path = "/calculate",
    tag = "management-game",
    params(
        ("game_id" = i64, Path, description = "Game id"),
    ),
    responses(
        (status = 200, description = "Calculation refreshed", body = EmptyJson),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "calculate_game"))]
pub async fn calculate_game(
    State(s): State<Arc<AppState>>,
    Path(game_id): Path<i64>,
) -> Result<Json<EmptyJson>, WebError> {
    let game = crate::util::loader::prepare_game(&s.db.conn, game_id).await?;
    s.score.force_refresh(game.id).await?;

    Ok(Json(EmptyJson::default()))
}

#[cfg(test)]
mod tests {
    use super::UpdateGameRequest;

    #[test]
    fn update_game_accepts_partial_request_without_timestamps() {
        let request: UpdateGameRequest = serde_json::from_str(r#"{"enabled":true}"#).unwrap();

        assert_eq!(request.enabled, Some(true));
        assert!(request.started_at.is_none());
        assert!(request.frozen_at.is_none());
        assert!(request.ended_at.is_none());
    }
}
