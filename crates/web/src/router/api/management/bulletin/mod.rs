//! Publication, pinning and editing for administrators with configuration
//! access.

use std::sync::Arc;

use axum::{Json, extract::State, http::StatusCode};
use cds_db::{
    DbError,
    bulletin::{self, BulletinChanges},
};
use serde::Deserialize;
use serde_json::json;
use time::OffsetDateTime;
use utoipa_axum::{router::OpenApiRouter, routes};

use crate::{
    extract::{Extension, Json as ReqJson, Path, Query},
    router::api::bulletin::{BulletinResponse, ListBulletinsResponse, filters, list},
    traits::{AppState, AuthPrincipal, EmptyJson, WebError},
};

pub(super) fn router() -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::new()
        .routes(routes!(list_admin_bulletins, create_bulletin))
        .routes(routes!(
            get_admin_bulletin,
            update_bulletin,
            delete_bulletin
        ))
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
struct ListAdminBulletinsRequest {
    /// Title or #ID.
    q: Option<String>,
    /// Omit to include drafts and published bulletins.
    published: Option<bool>,
    page: Option<u32>,
    size: Option<u64>,
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
struct CreateBulletinRequest {
    title: String,
    content: String,
    cover_hash: Option<String>,
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
struct UpdateBulletinRequest {
    /// Exact timestamp of the reviewed version.
    #[serde(with = "cds_db::time_format")]
    updated_at: OffsetDateTime,
    title: Option<String>,
    content: Option<String>,
    /// Omit to keep the cover. Send null to clear it.
    #[serde(default, with = "serde_with::rust::double_option")]
    #[schema(value_type = Option<String>)]
    cover_hash: Option<Option<String>>,
    published: Option<bool>,
    pinned: Option<bool>,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
struct BulletinVersion {
    #[serde(with = "cds_db::time_format")]
    updated_at: OffsetDateTime,
}

fn valid_hash(hash: &str) -> bool {
    hash.len() == 64
        && hash
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

async fn check_cover(state: &AppState, hash: Option<&str>) -> Result<(), WebError> {
    if let Some(hash) = hash
        && (!valid_hash(hash) || !state.media.exists("media", hash).await?)
    {
        return Err(WebError::BadRequest(json!("bad_request")));
    }
    Ok(())
}

fn mutation_error(err: DbError) -> WebError {
    match err {
        DbError::BadRequest(code) => WebError::BadRequest(json!(code)),
        err => err.into(),
    }
}

#[utoipa::path(
    get,
    path = "/",
    tag = "management-bulletin",
    params(ListAdminBulletinsRequest),
    responses(
        (status = 200, description = "Matching bulletins", body = ListBulletinsResponse),
        (status = 400, description = "Invalid filters", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Configuration access required", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "list_admin_bulletins"))]
async fn list_admin_bulletins(
    State(state): State<Arc<AppState>>,
    Query(params): Query<ListAdminBulletinsRequest>,
) -> Result<Json<ListBulletinsResponse>, WebError> {
    let (id, keyword) = super::parse_list_search(params.q.as_deref());
    let options = bulletin::FindBulletinsOptions {
        id,
        keyword,
        ..filters(params.page, params.size, params.published)
    };
    list(&state, options).await
}

#[utoipa::path(
    get,
    path = "/{bulletin_id}",
    tag = "management-bulletin",
    params(("bulletin_id" = i64, Path, description = "Bulletin id")),
    responses(
        (status = 200, description = "Draft or published bulletin", body = BulletinResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Configuration access required", body = crate::traits::ErrorResponse),
        (status = 404, description = "Bulletin not found", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_admin_bulletin", bulletin_id))]
async fn get_admin_bulletin(
    State(state): State<Arc<AppState>>,
    Path(bulletin_id): Path<i64>,
) -> Result<Json<BulletinResponse>, WebError> {
    let row = bulletin::find_by_id(&state.db.conn, bulletin_id, false).await?;
    Ok(Json(row.into()))
}

#[utoipa::path(
    post,
    path = "/",
    tag = "management-bulletin",
    request_body = CreateBulletinRequest,
    responses(
        (status = 201, description = "Draft bulletin created", body = BulletinResponse),
        (status = 400, description = "Invalid bulletin", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Configuration access required", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "create_bulletin"))]
async fn create_bulletin(
    State(state): State<Arc<AppState>>,
    Extension(principal): Extension<AuthPrincipal>,
    ReqJson(body): ReqJson<CreateBulletinRequest>,
) -> Result<(StatusCode, Json<BulletinResponse>), WebError> {
    let author = principal
        .operator
        .ok_or(WebError::Unauthorized(json!("unauthorized")))?;
    check_cover(&state, body.cover_hash.as_deref()).await?;
    let row = bulletin::create(
        &state.db.conn,
        author.id,
        body.title,
        body.content,
        body.cover_hash,
    )
    .await
    .map_err(mutation_error)?;
    Ok((StatusCode::CREATED, Json(row.into())))
}

#[utoipa::path(
    patch,
    path = "/{bulletin_id}",
    tag = "management-bulletin",
    params(("bulletin_id" = i64, Path, description = "Bulletin id")),
    request_body = UpdateBulletinRequest,
    responses(
        (status = 200, description = "Bulletin updated", body = BulletinResponse),
        (status = 400, description = "Invalid changes", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Configuration access required", body = crate::traits::ErrorResponse),
        (status = 404, description = "Bulletin not found", body = crate::traits::ErrorResponse),
        (status = 409, description = "Bulletin changed", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "update_bulletin", bulletin_id))]
async fn update_bulletin(
    State(state): State<Arc<AppState>>,
    Path(bulletin_id): Path<i64>,
    Extension(principal): Extension<AuthPrincipal>,
    ReqJson(body): ReqJson<UpdateBulletinRequest>,
) -> Result<Json<BulletinResponse>, WebError> {
    let editor = principal
        .operator
        .ok_or(WebError::Unauthorized(json!("unauthorized")))?;
    if body.title.is_none()
        && body.content.is_none()
        && body.cover_hash.is_none()
        && body.published.is_none()
        && body.pinned.is_none()
    {
        return Err(WebError::BadRequest(json!("bad_request")));
    }
    check_cover(&state, body.cover_hash.as_ref().and_then(Option::as_deref)).await?;
    let changes = BulletinChanges {
        title: body.title,
        content: body.content,
        cover_hash: body.cover_hash,
        published: body.published,
        pinned: body.pinned,
    };
    let row = bulletin::update(
        &state.db.conn,
        bulletin_id,
        body.updated_at,
        editor.id,
        changes,
    )
    .await
    .map_err(mutation_error)?;
    Ok(Json(row.into()))
}

#[utoipa::path(
    delete,
    path = "/{bulletin_id}",
    tag = "management-bulletin",
    params(("bulletin_id" = i64, Path, description = "Bulletin id"), BulletinVersion),
    responses(
        (status = 200, description = "Bulletin deleted", body = EmptyJson),
        (status = 400, description = "Invalid version", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Configuration access required", body = crate::traits::ErrorResponse),
        (status = 404, description = "Bulletin not found", body = crate::traits::ErrorResponse),
        (status = 409, description = "Bulletin changed", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "delete_bulletin", bulletin_id))]
async fn delete_bulletin(
    State(state): State<Arc<AppState>>,
    Path(bulletin_id): Path<i64>,
    Query(version): Query<BulletinVersion>,
) -> Result<Json<EmptyJson>, WebError> {
    bulletin::delete(&state.db.conn, bulletin_id, version.updated_at).await?;
    Ok(Json(EmptyJson::default()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_only_accepts_draft_content() {
        let draft = json!({"title":"Draft","content":"","cover_hash":null});
        assert!(serde_json::from_value::<CreateBulletinRequest>(draft.clone()).is_ok());
        for forbidden in ["published", "pinned", "created_by", "updated_by"] {
            let mut body = draft.clone();
            body[forbidden] = json!(true);
            assert!(serde_json::from_value::<CreateBulletinRequest>(body).is_err());
        }
    }

    #[test]
    fn patches_require_version_and_distinguish_removed_covers_from_omissions() {
        let mut patch = json!({"updated_at":"2026-12-20T05:00:00.123456Z","pinned":true});
        let parsed: UpdateBulletinRequest = serde_json::from_value(patch.clone()).unwrap();
        assert_eq!(parsed.updated_at.microsecond(), 123456);
        assert_eq!(parsed.cover_hash, None);
        patch["cover_hash"] = serde_json::Value::Null;
        let parsed: UpdateBulletinRequest = serde_json::from_value(patch.clone()).unwrap();
        assert_eq!(parsed.cover_hash, Some(None));
        for forbidden in ["created_by", "updated_by"] {
            let mut body = patch.clone();
            body[forbidden] = json!(42);
            assert!(serde_json::from_value::<UpdateBulletinRequest>(body).is_err());
        }
        assert!(serde_json::from_value::<UpdateBulletinRequest>(json!({"pinned":true})).is_err());
    }

    #[test]
    fn only_media_hashes_are_valid_covers() {
        assert!(valid_hash(&cds_media::util::hash(vec![1, 2, 3])));
        assert!(!valid_hash(&"g".repeat(64)));
        assert!(!valid_hash(&"a".repeat(63)));
        assert!(!valid_hash("../file"));
    }
}
