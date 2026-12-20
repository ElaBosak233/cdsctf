//! Avatar moderation under the user management permission gate.

use std::sync::Arc;

use axum::{
    Json,
    extract::{DefaultBodyLimit, Multipart, State},
};
use utoipa_axum::{router::OpenApiRouter, routes};

use crate::{
    extract::Path,
    router::api::user::UserResponse,
    traits::{AppState, WebError},
    util::{loader::prepare_user, media},
};

pub fn router() -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::new()
        .routes(routes!(save_admin_user_avatar, delete_admin_user_avatar))
        .layer(DefaultBodyLimit::max(media::AVATAR_BODY_LIMIT))
}

/// Replace a user's avatar independently of other profile fields.
#[utoipa::path(
    post,
    path = "/",
    tag = "management-user",
    params(("user_id" = i64, Path, description = "Target user id")),
    request_body(content_type = "multipart/form-data"),
    responses(
        (status = 200, description = "Updated user", body = UserResponse),
        (status = 400, description = "Invalid image", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Forbidden", body = crate::traits::ErrorResponse),
        (status = 404, description = "User not found", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "save_admin_user_avatar", user_id = user_id))]
async fn save_admin_user_avatar(
    State(s): State<Arc<AppState>>,
    Path(user_id): Path<i64>,
    multipart: Multipart,
) -> Result<Json<UserResponse>, WebError> {
    let target = prepare_user(&s.db.conn, user_id).await?;
    let user = media::save_user_avatar(&s, target.id, multipart).await?;
    Ok(Json(UserResponse { user }))
}

/// Clear only this user's avatar. The media object may be shared by other
/// profiles.
#[utoipa::path(
    delete,
    path = "/",
    tag = "management-user",
    params(("user_id" = i64, Path, description = "Target user id")),
    responses(
        (status = 200, description = "Updated user", body = UserResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Forbidden", body = crate::traits::ErrorResponse),
        (status = 404, description = "User not found", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "delete_admin_user_avatar", user_id = user_id))]
async fn delete_admin_user_avatar(
    State(s): State<Arc<AppState>>,
    Path(user_id): Path<i64>,
) -> Result<Json<UserResponse>, WebError> {
    let target = prepare_user(&s.db.conn, user_id).await?;
    let user = media::set_user_avatar_hash(&s, target.id, None).await?;
    Ok(Json(UserResponse { user }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn avatar_routes_accept_multipart_upload_and_deletion_for_one_user() {
        let path = "/management/users/{user_id}/avatar";
        let api = OpenApiRouter::new().nest(path, router()).into_openapi();
        let endpoint = serde_json::to_value(&api.paths.paths[path]).unwrap();
        assert!(endpoint["post"]["requestBody"]["content"]["multipart/form-data"].is_object());
        assert!(endpoint["delete"].get("requestBody").is_none());
        for method in ["post", "delete"] {
            let parameter = &endpoint[method]["parameters"][0];
            assert_eq!(parameter["name"], "user_id");
            assert_eq!(parameter["in"], "path");
        }
    }
}
