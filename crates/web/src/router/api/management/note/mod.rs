//! Administrative review of public and private notes.

use axum::{Json, extract::State, middleware::from_fn};
use cds_db::{
    note::{self, FindNotesOptions},
    sea_orm::DatabaseConnection,
};
use serde::Deserialize;
use serde_json::json;
use utoipa_axum::{router::OpenApiRouter, routes};

use crate::{
    extract::{Json as ReqJson, Path, Query},
    middleware::auth::require_management_note,
    router::api::note::ListNotesResponse,
    traits::{EmptyJson, WebError},
};

pub(super) fn router() -> OpenApiRouter<DatabaseConnection> {
    OpenApiRouter::new()
        .routes(routes!(list_admin_notes))
        .routes(routes!(make_note_private, delete_note))
        .route_layer(from_fn(require_management_note))
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
struct ListAdminNotesRequest {
    /// Search author, challenge title or content, or use #ID for one note.
    q: Option<String>,
    /// Omit to include both public and private notes.
    public: Option<bool>,
    page: Option<u32>,
    size: Option<u64>,
}

impl From<ListAdminNotesRequest> for FindNotesOptions {
    fn from(params: ListAdminNotesRequest) -> Self {
        let (id, keyword) = super::parse_list_search(params.q.as_deref());
        Self {
            id,
            keyword,
            public: params.public,
            page: Some(u64::from(params.page.unwrap_or(1).max(1))),
            size: Some(params.size.unwrap_or(10).clamp(1, 100)),
            sorts: Some("-updated_at,-id".into()),
            ..Default::default()
        }
    }
}

#[utoipa::path(
    get,
    path = "/",
    tag = "management-note",
    params(ListAdminNotesRequest),
    responses(
        (status = 200, description = "Matching notes", body = ListNotesResponse),
        (status = 400, description = "Invalid filters", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Note management required", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "list_admin_notes"))]
async fn list_admin_notes(
    State(db): State<DatabaseConnection>,
    Query(params): Query<ListAdminNotesRequest>,
) -> Result<Json<ListNotesResponse>, WebError> {
    let (notes, total) = note::find(&db, params.into()).await?;
    Ok(Json(ListNotesResponse { notes, total }))
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
struct ReviewedVersion {
    /// Exact RFC 3339 timestamp returned by the note list.
    #[serde(with = "cds_db::time_format")]
    updated_at: time::OffsetDateTime,
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
struct MakeNotePrivateRequest {
    /// Must be false. Only the author can publish a note.
    public: bool,
}

#[utoipa::path(
    patch,
    path = "/{note_id}",
    tag = "management-note",
    params(("note_id" = i64, Path, description = "Note id"), ReviewedVersion),
    request_body = MakeNotePrivateRequest,
    responses(
        (status = 200, description = "Note made private", body = EmptyJson),
        (status = 400, description = "Invalid version or visibility", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Note management required", body = crate::traits::ErrorResponse),
        (status = 404, description = "Note not found", body = crate::traits::ErrorResponse),
        (status = 409, description = "Note changed or already private", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "make_note_private", note_id = note_id))]
async fn make_note_private(
    State(db): State<DatabaseConnection>,
    Path(note_id): Path<i64>,
    Query(version): Query<ReviewedVersion>,
    ReqJson(body): ReqJson<MakeNotePrivateRequest>,
) -> Result<Json<EmptyJson>, WebError> {
    if body.public {
        return Err(WebError::BadRequest(json!("invalid_request")));
    }
    note::make_private(&db, note_id, version.updated_at).await?;
    Ok(Json(EmptyJson::default()))
}

#[utoipa::path(
    delete,
    path = "/{note_id}",
    tag = "management-note",
    params(("note_id" = i64, Path, description = "Note id"), ReviewedVersion),
    responses(
        (status = 200, description = "Note deleted", body = EmptyJson),
        (status = 400, description = "Invalid version", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Note management required", body = crate::traits::ErrorResponse),
        (status = 404, description = "Note not found", body = crate::traits::ErrorResponse),
        (status = 409, description = "Note changed", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "delete_note", note_id = note_id))]
async fn delete_note(
    State(db): State<DatabaseConnection>,
    Path(note_id): Path<i64>,
    Query(version): Query<ReviewedVersion>,
) -> Result<Json<EmptyJson>, WebError> {
    note::delete(&db, note_id, version.updated_at).await?;
    Ok(Json(EmptyJson::default()))
}

#[cfg(test)]
mod tests {
    use axum::{
        body::Body,
        http::{Method, Request, StatusCode},
    };
    use cds_db::{Permission, UserAccountView};
    use tower::ServiceExt;

    use super::*;
    use crate::traits::AuthPrincipal;

    #[test]
    fn searches_all_notes_by_default_and_can_filter_by_visibility_and_id() {
        let options = |uri: &str| {
            let params =
                axum::extract::Query::<ListAdminNotesRequest>::try_from_uri(&uri.parse().unwrap())
                    .unwrap();
            FindNotesOptions::from(params.0)
        };
        let all = options("/notes?q=Alice");
        assert_eq!(all.keyword.as_deref(), Some("Alice"));
        assert_eq!(all.public, None);
        assert_eq!(all.sorts.as_deref(), Some("-updated_at,-id"));
        assert_eq!((all.page, all.size), (Some(1), Some(10)));

        let private = options("/notes?q=%2342&public=false&page=0&size=500");
        assert_eq!((private.id, private.keyword), (Some(42), None));
        assert_eq!(private.public, Some(false));
        assert_eq!((private.page, private.size), (Some(1), Some(100)));
        assert_eq!(options("/notes?public=true").public, Some(true));
    }

    const REVIEWED: &str = "/notes/9?updated_at=2026-12-20T08%3A30%3A00.123456Z";

    #[test]
    fn reviewed_version_keeps_postgres_precision() {
        let version =
            axum::extract::Query::<ReviewedVersion>::try_from_uri(&REVIEWED.parse().unwrap())
                .unwrap();
        assert_eq!(version.updated_at.microsecond(), 123456);
    }

    async fn status(
        method: Method,
        uri: &str,
        permission: Option<Permission>,
        body: &'static str,
    ) -> StatusCode {
        let principal = AuthPrincipal {
            operator: permission.map(|permission| UserAccountView {
                id: 1,
                name: "Reviewer".into(),
                username: "reviewer".into(),
                banned: false,
                permissions: vec![permission],
                description: None,
                hashed_password: String::new(),
                avatar_hash: None,
                created_at: time::OffsetDateTime::UNIX_EPOCH,
                updated_at: time::OffsetDateTime::UNIX_EPOCH,
            }),
            ..Default::default()
        };
        let request = Request::builder()
            .uri(uri)
            .method(method)
            .header("Content-Type", "application/json")
            .extension(principal)
            .body(Body::from(body))
            .unwrap();
        // All the requests below must be rejected before reaching storage.
        let (app, _) = OpenApiRouter::new()
            .nest("/notes", router())
            .with_state::<()>(DatabaseConnection::default())
            .split_for_parts();
        app.oneshot(request).await.unwrap().status()
    }

    #[tokio::test]
    async fn every_note_management_route_requires_note_management() {
        for method in [Method::GET, Method::PATCH, Method::DELETE] {
            let uri = if method == Method::GET {
                "/notes"
            } else {
                REVIEWED
            };
            for (permission, expected) in [
                (None, StatusCode::UNAUTHORIZED),
                (Some(Permission::Basic), StatusCode::FORBIDDEN),
                (Some(Permission::ManagementChallenge), StatusCode::FORBIDDEN),
                (Some(Permission::ManagementUser), StatusCode::FORBIDDEN),
                (Some(Permission::ManagementBulletin), StatusCode::FORBIDDEN),
            ] {
                assert_eq!(
                    status(method.clone(), uri, permission, r#"{"public":false}"#).await,
                    expected
                );
            }
        }
    }

    #[tokio::test]
    async fn both_moderation_actions_require_a_valid_version() {
        for method in [Method::PATCH, Method::DELETE] {
            for uri in ["/notes/9", "/notes/9?updated_at=invalid"] {
                assert_eq!(
                    status(
                        method.clone(),
                        uri,
                        Some(Permission::ManagementNote),
                        r#"{"public":false}"#
                    )
                    .await,
                    StatusCode::BAD_REQUEST
                );
            }
        }
    }

    #[tokio::test]
    async fn moderators_cannot_publish_or_rewrite_notes() {
        for body in [
            r#"{"public":true}"#,
            r#"{"public":false,"content":"edit"}"#,
            "{}",
        ] {
            assert_eq!(
                status(
                    Method::PATCH,
                    REVIEWED,
                    Some(Permission::ManagementNote),
                    body
                )
                .await,
                StatusCode::BAD_REQUEST,
            );
        }
    }
}
