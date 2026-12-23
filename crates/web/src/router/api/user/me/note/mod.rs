//! HTTP routing for `note` — Axum router wiring and OpenAPI route registration.

use std::sync::Arc;

use axum::{Json, Router, extract::State};
use cds_db::{
    note::{ActiveModel, FindNotesOptions, NoteView},
    sea_orm::{Set, Unchanged},
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::{
    extract::{Extension, Json as ReqJson, Query},
    traits::{AppState, AuthPrincipal, WebError},
};

/// Builds the Axum router fragment for this module.

pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(routes!(get_my_note).with_state(state.clone()))
        .routes(routes!(save_my_note).with_state(state.clone()))
}

#[derive(Clone, Debug, Serialize, Deserialize, utoipa::ToSchema, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
pub struct GetMyNoteRequest {
    pub challenge_id: Option<i64>,
    pub size: Option<u64>,
    pub page: Option<u64>,
    pub sorts: Option<String>,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct MyNotesListResponse {
    pub notes: Vec<NoteView>,
    pub total: u64,
}

/// Returns my note.
#[utoipa::path(
    get,
    path = "/",
    tag = "user",
    params(GetMyNoteRequest),
    responses(
        (status = 200, description = "My notes", body = MyNotesListResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_my_note"))]
pub async fn get_my_note(
    State(s): State<Arc<AppState>>,
    Extension(ap): Extension<AuthPrincipal>,
    Query(params): Query<GetMyNoteRequest>,
) -> Result<Json<MyNotesListResponse>, WebError> {
    let operator = ap
        .operator
        .ok_or(WebError::Unauthorized(json!("unauthorized")))?;

    let (notes, total) = cds_db::note::find(
        &s.db.conn,
        FindNotesOptions {
            user_id: Some(operator.id),
            challenge_id: params.challenge_id,
            size: params.size,
            page: params.page,
            sorts: params.sorts,
            ..Default::default()
        },
    )
    .await?;

    Ok(Json(MyNotesListResponse { notes, total }))
}

#[derive(Clone, Debug, Serialize, Deserialize, utoipa::ToSchema)]
pub struct SaveMyNoteRequest {
    pub content: String,
    pub public: bool,
    pub challenge_id: i64,
    /// Send both expected fields when editing an existing note.
    pub expected_id: Option<i64>,
    #[serde(default, with = "cds_db::time_format::option")]
    pub expected_updated_at: Option<time::OffsetDateTime>,
}

impl SaveMyNoteRequest {
    fn expected_version(&self) -> Result<Option<(i64, time::OffsetDateTime)>, WebError> {
        match (self.expected_id, self.expected_updated_at) {
            (Some(id), Some(timestamp)) => Ok(Some((id, timestamp))),
            (None, None) => Ok(None),
            _ => Err(WebError::BadRequest(json!("invalid_request"))),
        }
    }
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct NoteResponse {
    pub note: NoteView,
}

/// Persists the authenticated user's personal note blob.
#[utoipa::path(
    post,
    path = "/",
    tag = "user",
    request_body = SaveMyNoteRequest,
    responses(
        (status = 200, description = "Note saved", body = NoteResponse),
        (status = 400, description = "Invalid note version", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Forbidden", body = crate::traits::ErrorResponse),
        (status = 409, description = "Note changed or deleted", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "save_my_note"))]
pub async fn save_my_note(
    State(s): State<Arc<AppState>>,
    Extension(ap): Extension<AuthPrincipal>,
    ReqJson(body): ReqJson<SaveMyNoteRequest>,
) -> Result<Json<NoteResponse>, WebError> {
    let operator = ap
        .operator
        .ok_or(WebError::Unauthorized(json!("unauthorized")))?;
    let expected = body.expected_version()?;

    let challenge = crate::util::loader::prepare_challenge(&s.db.conn, body.challenge_id).await?;

    if !challenge.public {
        return Err(WebError::Forbidden(json!("forbidden")));
    }

    if let Some((id, updated_at)) = expected {
        let note = cds_db::note::update_if_current(
            &s.db.conn,
            operator.id,
            body.challenge_id,
            id,
            updated_at,
            body.content,
            body.public,
        )
        .await?;
        return Ok(Json(NoteResponse { note }));
    }

    // Older clients create and edit notes without a version.
    let note = match cds_db::note::find_by_user_id_and_challenge_id(
        &s.db.conn,
        operator.id,
        body.challenge_id,
    )
    .await?
    {
        Some(note) => {
            cds_db::note::update(
                &s.db.conn,
                ActiveModel {
                    id: Unchanged(note.id),
                    content: Set(body.content),
                    public: Set(body.public),
                    challenge_id: Unchanged(note.challenge_id),
                    user_id: Unchanged(note.user_id),
                    ..Default::default()
                },
            )
            .await?
        }
        None => {
            cds_db::note::create(
                &s.db.conn,
                ActiveModel {
                    content: Set(body.content),
                    public: Set(body.public),
                    challenge_id: Set(body.challenge_id),
                    user_id: Set(operator.id),
                    ..Default::default()
                },
            )
            .await?
        }
    };

    Ok(Json(NoteResponse { note }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_is_optional_but_requires_both_fields() {
        let mut body = json!({"content":"draft", "public":false, "challenge_id":8});
        let parse = |body| serde_json::from_value::<SaveMyNoteRequest>(body).unwrap();
        assert_eq!(parse(body.clone()).expected_version().unwrap(), None);

        body["expected_id"] = json!(9);
        assert!(parse(body.clone()).expected_version().is_err());
        body["expected_updated_at"] = json!("2026-12-20T08:30:00.123456Z");
        let (id, version) = parse(body.clone()).expected_version().unwrap().unwrap();
        assert_eq!((id, version.microsecond()), (9, 123456));
        body.as_object_mut().unwrap().remove("expected_id");
        assert!(parse(body).expected_version().is_err());
    }
}
