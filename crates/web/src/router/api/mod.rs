//! Public HTTP API under `/api`: nests feature routers and attaches management
//! auth middleware.
//!
//! [`openapi_documented_under_api`] is the **single** OpenAPI-aware tree merged
//! into the top-level [`crate::docs::ApiDoc`] in [`crate::router::router`].

mod bulletin;

/// Defines the management submodule (see sibling `*.rs` files).
pub mod management;

/// Defines the `challenge` submodule (see sibling `*.rs` files).
pub mod challenge;

/// Defines the `config` submodule (see sibling `*.rs` files).
pub mod config;

/// Defines the `game` submodule (see sibling `*.rs` files).
pub mod game;

/// Defines the `instance` submodule (see sibling `*.rs` files).
pub mod instance;

/// Defines the `idp` submodule (see sibling `*.rs` files).
pub mod idp;

/// Defines the `media` submodule (see sibling `*.rs` files).
mod media;

/// Defines the `note` submodule (see sibling `*.rs` files).
mod note;

/// Defines the `submission` submodule (see sibling `*.rs` files).
pub mod submission;

/// Defines the `user` submodule (see sibling `*.rs` files).
pub mod user;

use std::sync::Arc;

use axum::{Json, Router};
use serde_json::json;
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::traits::AppState;

/// Full `/api` route tree (with OpenAPI metadata) for nesting under
/// [`OpenApiRouter::nest("/api", ...)`].
pub fn openapi_documented_under_api(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(routes!(index).with_state(state.clone()))
        .nest("/bulletins", bulletin::router())
        .nest("/configs", config::router(state.clone()))
        .nest("/users", user::router(state.clone()))
        .nest("/challenges", challenge::router(state.clone()))
        .nest("/games", game::router(state.clone()))
        .nest("/idps", idp::router(state.clone()))
        .nest("/instances", instance::router(state.clone()))
        .nest("/notes", note::router(state.clone()))
        .nest("/media", media::router(state.clone()))
        .nest("/submissions", submission::router(state.clone()))
        .nest(
            "/management",
            management::router(state.clone()).route_layer(axum::middleware::from_fn(
                crate::middleware::auth::require_management,
            )),
        )
        .route_layer(axum::middleware::from_fn_with_state(
            state,
            crate::middleware::auth::extract,
        ))
        // The event feed authenticates with a game credential, never a PAT or cookie.
        .merge(game::game_id::events::router())
}

/// Welcome payload for `GET /api/`.
#[derive(serde::Serialize, utoipa::ToSchema)]
pub struct IndexResponse {
    /// Arbitrary JSON message (marketing / version hints).
    pub message: serde_json::Value,
}

/// HTTP handler for the API index route.
#[utoipa::path(
    get,
    path = "/",
    tag = "system",
    responses((status = 200, description = "Welcome payload", body = IndexResponse))
)]
#[tracing::instrument(skip_all, fields(handler = "index"))]
pub async fn index() -> Json<IndexResponse> {
    Json(IndexResponse {
        message: json!("This is the heart of CdsCTF!"),
    })
}
