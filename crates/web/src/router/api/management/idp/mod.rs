//! Admin IdP management.

/// Defines the `avatar` submodule (see sibling `*.rs` files).
mod avatar;

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
};
use cds_db::{
    IdpView,
    sea_orm::{
        ActiveModelTrait,
        ActiveValue::{NotSet, Set, Unchanged},
    },
};
use cds_engine::traits::EngineError;
use garde::Validate;
use serde::{Deserialize, Serialize};
use serde_json::json;
use tracing::error;
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::{
    extract::{Json as ReqJson, VJson},
    traits::{AppState, EmptyJson, WebError},
};

#[derive(Debug, Serialize, utoipa::ToSchema)]
pub struct IdpLintResponse {
    pub markers: Vec<cds_engine::traits::DiagnosticMarker>,
}

pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(routes!(list_idps).with_state(state.clone()))
        .routes(routes!(create_idp).with_state(state.clone()))
        .routes(routes!(get_idp).with_state(state.clone()))
        .routes(routes!(update_idp).with_state(state.clone()))
        .routes(routes!(delete_idp).with_state(state.clone()))
        .routes(routes!(lint_idp_script).with_state(state.clone()))
        .nest("/{idp_id}/avatar", avatar::router(state.clone()))
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct AdminIdpsResponse {
    pub idps: Vec<IdpView>,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct AdminIdpResponse {
    pub idp: IdpView,
}

#[derive(Clone, Debug, Deserialize, Validate, utoipa::ToSchema)]
#[garde(allow_unvalidated)]
pub struct CreateIdpRequest {
    #[garde(length(min = 1, max = 127))]
    pub name: String,
    pub enabled: Option<bool>,
    #[serde(default)]
    pub registration_enabled: bool,
    pub portal: Option<String>,
    pub script: String,
}

#[derive(Debug, Deserialize, Validate, utoipa::ToSchema)]
#[garde(allow_unvalidated)]
#[serde(deny_unknown_fields)]
pub struct UpdateIdpRequest {
    #[garde(inner(length(min = 1, max = 127)))]
    pub name: Option<String>,
    pub enabled: Option<bool>,
    pub registration_enabled: Option<bool>,
    /// Omit to keep the current URL, or send null to clear it.
    #[serde(default, with = "serde_with::rust::double_option")]
    #[schema(value_type = Option<String>)]
    pub portal: Option<Option<String>>,
    pub script: Option<String>,
}

#[derive(Clone, Debug, Deserialize, utoipa::ToSchema)]
pub struct LintIdpScriptRequest {
    pub script: String,
}

async fn validate_script(script: &str) -> Result<(), WebError> {
    cds_idp::Idp::lint(script).await.map_err(|err| match err {
        EngineError::DiagnosticsError(markers) => {
            WebError::BadRequest(json!({ "code": "idp_script_invalid", "markers": markers }))
        }
        _ => {
            tracing::warn!(error = ?err, "identity provider script lint failed");
            WebError::BadRequest(json!("idp_script_invalid"))
        }
    })
}

#[utoipa::path(
    get,
    path = "/",
    tag = "management-idp",
    responses((status = 200, description = "IdPs", body = AdminIdpsResponse))
)]
#[tracing::instrument(skip_all, fields(handler = "admin_list_idps"))]
pub async fn list_idps(
    State(s): State<Arc<AppState>>,
) -> Result<Json<AdminIdpsResponse>, WebError> {
    let idps = cds_db::idp::find_idps::<IdpView>(&s.db.conn).await?;
    Ok(Json(AdminIdpsResponse { idps }))
}

#[utoipa::path(
    post,
    path = "/",
    tag = "management-idp",
    request_body = CreateIdpRequest,
    responses(
        (status = 201, description = "Created IdP", body = AdminIdpResponse),
        (status = 400, description = "Bad request", body = crate::traits::ErrorResponse)
    )
)]
#[tracing::instrument(skip_all, fields(handler = "admin_create_idp"))]
pub async fn create_idp(
    State(s): State<Arc<AppState>>,
    VJson(body): VJson<CreateIdpRequest>,
) -> Result<(StatusCode, Json<AdminIdpResponse>), WebError> {
    validate_script(&body.script).await?;
    let idp = cds_db::idp::create_idp::<IdpView>(
        &s.db.conn,
        cds_db::idp::IdpActiveModel {
            registration_enabled: Set(body.registration_enabled),
            name: Set(body.name),
            enabled: body.enabled.map_or(NotSet, Set),
            portal: Set(body.portal),
            script: Set(body.script),
            ..Default::default()
        },
    )
    .await?;
    Ok((StatusCode::CREATED, Json(AdminIdpResponse { idp })))
}

#[utoipa::path(
    get,
    path = "/{idp_id}",
    tag = "management-idp",
    params(("idp_id" = i64, Path, description = "IdP id")),
    responses((status = 200, description = "IdP", body = AdminIdpResponse))
)]
#[tracing::instrument(skip_all, fields(handler = "admin_get_idp"))]
pub async fn get_idp(
    State(s): State<Arc<AppState>>,
    Path(idp_id): Path<i64>,
) -> Result<Json<AdminIdpResponse>, WebError> {
    let idp = cds_db::idp::find_idp_by_id::<IdpView>(&s.db.conn, idp_id)
        .await?
        .ok_or(WebError::NotFound(json!("idp_not_found")))?;
    Ok(Json(AdminIdpResponse { idp }))
}

#[utoipa::path(
    patch,
    path = "/{idp_id}",
    tag = "management-idp",
    params(("idp_id" = i64, Path, description = "IdP id")),
    request_body = UpdateIdpRequest,
    responses(
        (status = 200, description = "Updated IdP", body = AdminIdpResponse),
        (status = 404, description = "Unknown IdP", body = crate::traits::ErrorResponse)
    )
)]
#[tracing::instrument(skip_all, fields(handler = "admin_update_idp"))]
pub async fn update_idp(
    State(s): State<Arc<AppState>>,
    Path(idp_id): Path<i64>,
    VJson(body): VJson<UpdateIdpRequest>,
) -> Result<Json<AdminIdpResponse>, WebError> {
    let previous = cds_db::idp::find_idp_by_id::<IdpView>(&s.db.conn, idp_id)
        .await?
        .ok_or(WebError::NotFound(json!("idp_not_found")))?;
    if let Some(script) = &body.script {
        validate_script(script).await?;
    }

    let update = cds_db::idp::IdpActiveModel {
        id: Unchanged(idp_id),
        name: body.name.map_or(NotSet, Set),
        enabled: body.enabled.map_or(NotSet, Set),
        registration_enabled: body.registration_enabled.map_or(NotSet, Set),
        portal: body.portal.map_or(NotSet, Set),
        script: body.script.map_or(NotSet, Set),
        ..Default::default()
    };
    let idp = if update.is_changed() {
        cds_db::idp::update_idp::<IdpView>(&s.db.conn, update).await?
    } else {
        previous
    };
    Ok(Json(AdminIdpResponse { idp }))
}

#[utoipa::path(
    delete,
    path = "/{idp_id}",
    tag = "management-idp",
    params(("idp_id" = i64, Path, description = "IdP id")),
    responses((status = 200, description = "Deleted", body = EmptyJson))
)]
#[tracing::instrument(skip_all, fields(handler = "admin_delete_idp"))]
pub async fn delete_idp(
    State(s): State<Arc<AppState>>,
    Path(idp_id): Path<i64>,
) -> Result<Json<EmptyJson>, WebError> {
    cds_db::idp::delete_idp(&s.db.conn, idp_id).await?;
    Ok(Json(EmptyJson::default()))
}

#[utoipa::path(
    post,
    path = "/lint",
    tag = "management-idp",
    request_body = LintIdpScriptRequest,
    responses(
        (status = 200, description = "Lint markers (empty if clean)", body = IdpLintResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "admin_lint_idp_script"))]
pub async fn lint_idp_script(
    ReqJson(body): ReqJson<LintIdpScriptRequest>,
) -> Result<Json<IdpLintResponse>, WebError> {
    let lint = cds_idp::Idp::lint(&body.script).await;
    let diagnostics = if let Err(lint) = lint {
        match lint {
            EngineError::DiagnosticsError(diagnostics) => Some(diagnostics),
            _ => {
                error!("{:?}", lint);
                None
            }
        }
    } else {
        None
    };

    Ok(Json(IdpLintResponse {
        markers: diagnostics.unwrap_or_default(),
    }))
}

#[cfg(test)]
mod tests {
    use garde::Validate;

    use super::UpdateIdpRequest;

    #[test]
    fn provider_switches_are_independent_and_cannot_override_the_site_policy() {
        let request: UpdateIdpRequest =
            serde_json::from_str(r#"{"registration_enabled":true}"#).unwrap();
        assert_eq!(request.registration_enabled, Some(true));
        assert!(request.validate().is_ok());
        assert_eq!(request.enabled, None);
        assert_eq!(request.portal, None);
        assert_eq!(request.script, None);
        let cleared: UpdateIdpRequest = serde_json::from_str(r#"{"portal":null}"#).unwrap();
        assert_eq!(cleared.portal, Some(None));
        assert_eq!(cleared.registration_enabled, None);
        let paused: UpdateIdpRequest = serde_json::from_str(r#"{"enabled":false}"#).unwrap();
        assert_eq!(paused.registration_enabled, None);
        for key in ["basic_grant_policy", "registration_policy"] {
            assert!(
                serde_json::from_value::<UpdateIdpRequest>(
                    serde_json::json!({ (key): "immediate" })
                )
                .is_err()
            );
        }
    }
}
