//! HTTP routing for `writeup` — Axum router wiring and OpenAPI route
//! registration.

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Multipart, State},
    response::IntoResponse,
};
use cds_db::{
    TeamView,
    sea_orm::{Set, Unchanged},
};
use serde_json::json;
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use super::super::TeamResponse;
use crate::{
    extract::{Extension, Path},
    middleware::auth::basic_operator,
    traits::{AppState, AuthPrincipal, WebError},
    util,
    util::media::{WRITEUP_FILENAME, handle_multipart},
};

const MAX_WRITEUP_BYTES: usize = 50 * 1024 * 1024;
// The request also contains the multipart headers and boundary.
const WRITEUP_BODY_LIMIT: usize = MAX_WRITEUP_BYTES + 16 * 1024;

async fn read_writeup(multipart: Multipart) -> Result<Vec<u8>, WebError> {
    let data = handle_multipart(multipart, mime::PDF).await?;
    if data.is_empty() {
        return Err(WebError::BadRequest(json!("no_file")));
    }
    if data.len() > MAX_WRITEUP_BYTES {
        return Err(WebError::BadRequest(json!("size_too_large")));
    }
    Ok(data)
}

/// Builds the Axum router fragment for this module.

pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(routes!(get_team_write_up).with_state(state.clone()))
        .routes(
            routes!(save_team_write_up)
                .with_state(state.clone())
                .layer(DefaultBodyLimit::max(WRITEUP_BODY_LIMIT)),
        )
}

/// Returns team write up.
#[utoipa::path(
    get,
    path = "/",
    tag = "game",
    params(
        ("game_id" = i64, Path, description = "Game id"),
    ),
    responses(
        (status = 200, description = "Write-up file"),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Basic access required", body = crate::traits::ErrorResponse),
        (status = 404, description = "Not found", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_team_write_up"))]
pub async fn get_team_write_up(
    State(s): State<Arc<AppState>>,
    Extension(ext): Extension<AuthPrincipal>,
    Path(game_id): Path<i64>,
) -> Result<impl IntoResponse, WebError> {
    let operator = basic_operator(&ext)?;
    let game = util::loader::prepare_game(&s.db.conn, game_id).await?;
    util::loader::ensure_writeup_required(&game)?;
    let team = util::loader::prepare_self_team(&s.db.conn, game_id, operator.id).await?;

    util::media::get_write_up(s.media.clone(), game_id, team.id).await
}

/// Persists a team's write-up document.
#[utoipa::path(
    post,
    path = "/",
    tag = "game",
    params(
        ("game_id" = i64, Path, description = "Game id"),
    ),
    responses(
        (status = 200, description = "Write-up saved", body = TeamResponse),
        (status = 400, description = "Bad request", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Basic access required", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "save_team_write_up"))]
pub async fn save_team_write_up(
    State(s): State<Arc<AppState>>,
    Extension(ext): Extension<AuthPrincipal>,
    Path(game_id): Path<i64>,
    multipart: Multipart,
) -> Result<Json<TeamResponse>, WebError> {
    let operator = basic_operator(&ext)?;
    let game = util::loader::prepare_game(&s.db.conn, game_id).await?;
    util::loader::ensure_writeup_available(&game, time::OffsetDateTime::now_utc())?;
    let team = util::loader::prepare_self_team(&s.db.conn, game.id, operator.id).await?;
    let path = format!("games/{}/teams/{}/writeup", game.id, team.id);

    let data = read_writeup(multipart).await?;

    // A single PUT replaces the previous object without a delete-before-write
    // gap.
    let previous = s.media.scan_dir(path.clone()).await?;
    s.media
        .save(path.clone(), WRITEUP_FILENAME.to_owned(), data)
        .await
        .map_err(|_| WebError::InternalServerError(json!("internal_server_error")))?;

    let team = if team.has_writeup {
        team
    } else {
        cds_db::team::update::<TeamView>(
            &s.db.conn,
            cds_db::team::ActiveModel {
                id: Unchanged(team.id),
                has_writeup: Set(true),
                ..Default::default()
            },
        )
        .await?
    };

    for (name, _) in previous {
        if name != WRITEUP_FILENAME
            && name.ends_with(".pdf")
            && let Err(error) = s.media.delete(path.clone(), name).await
        {
            tracing::warn!(game_id, team_id = team.id, %error, "failed to remove legacy write-up");
        }
    }

    Ok(Json(TeamResponse::new(team, game.blacked_out)))
}

#[cfg(test)]
mod tests {
    use axum::{
        body::Body,
        http::{Request, StatusCode},
        routing::post,
    };
    use tower::ServiceExt;

    use super::*;

    #[tokio::test]
    async fn writeup_limit_excludes_multipart_headers() {
        let app = Router::new()
            .route("/", post(read_writeup))
            .layer(DefaultBodyLimit::max(WRITEUP_BODY_LIMIT));
        for (size, expected) in [
            (0, StatusCode::BAD_REQUEST),
            (50 * 1024 * 1024, StatusCode::OK),
            (50 * 1024 * 1024 + 1, StatusCode::BAD_REQUEST),
        ] {
            let mut body = Vec::with_capacity(size + 256);
            body.extend_from_slice(
                b"--test\r\nContent-Disposition: form-data; name=\"file\"; filename=\"writeup.pdf\"\r\nContent-Type: application/pdf\r\n\r\n",
            );
            body.resize(body.len() + size, 0);
            body.extend_from_slice(b"\r\n--test--\r\n");
            let request = Request::post("/")
                .header("Content-Type", "multipart/form-data; boundary=test")
                .body(Body::from(body))
                .unwrap();
            let response = app.clone().oneshot(request).await.unwrap();
            assert_eq!(response.status(), expected);
        }
    }
}
