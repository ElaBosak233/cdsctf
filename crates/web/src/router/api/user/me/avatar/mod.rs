//! HTTP routing for `avatar` — Axum router wiring and OpenAPI route
//! registration.

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Multipart, State},
};
use serde_json::json;
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::{
    extract::Extension,
    router::api::user::UserResponse,
    traits::{AppState, AuthPrincipal, EmptyJson, WebError},
    util::media,
};

/// Builds the Axum router fragment for this module.

pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(
            routes!(save_user_avatar)
                .with_state(state.clone())
                .layer(DefaultBodyLimit::max(media::AVATAR_BODY_LIMIT)),
        )
        .routes(routes!(delete_user_avatar).with_state(state.clone()))
}

/// Stores the authenticated user's avatar object.
#[utoipa::path(
    post,
    path = "/",
    tag = "user",
    responses(
        (status = 200, description = "Avatar saved", body = UserResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "save_user_avatar"))]
pub async fn save_user_avatar(
    State(s): State<Arc<AppState>>,
    Extension(ext): Extension<AuthPrincipal>,
    multipart: Multipart,
) -> Result<Json<UserResponse>, WebError> {
    let operator = ext.operator.ok_or(WebError::Unauthorized("".into()))?;

    let user = media::save_user_avatar(&s, operator.id, multipart).await?;

    Ok(Json(UserResponse { user }))
}

/// Deletes user avatar.
#[utoipa::path(
    delete,
    path = "/",
    tag = "user",
    responses(
        (status = 200, description = "Avatar removed", body = EmptyJson),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "delete_user_avatar"))]
pub async fn delete_user_avatar(
    State(s): State<Arc<AppState>>,
    Extension(ext): Extension<AuthPrincipal>,
) -> Result<Json<EmptyJson>, WebError> {
    let operator = ext.operator.ok_or(WebError::Unauthorized("".into()))?;

    let user = cds_db::user::find_by_id::<cds_db::user::Model>(&s.db.conn, operator.id)
        .await?
        .ok_or(WebError::NotFound(json!("not_found")))?;

    if let Some(hash) = user.avatar_hash {
        s.media.delete("media".to_owned(), hash).await?;
    }

    media::set_user_avatar_hash(&s, operator.id, None).await?;

    Ok(Json(EmptyJson::default()))
}
