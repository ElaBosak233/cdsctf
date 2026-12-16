//! Public routes for a single IdP.

/// Defines the `avatar` submodule (see sibling `*.rs` files).
mod avatar;

use std::{collections::HashMap, sync::Arc};

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
};
use cds_db::{
    EmailView, IdpSummary, IdpView, UserAccountView, UserIdpSource, UserIdpSummary, UserIdpView,
    sea_orm::{ActiveValue::Set, ConnectionTrait, NotSet, SqlErr, TransactionTrait},
};
use garde::Validate;
use serde::{Deserialize, Serialize};
use serde_json::json;
use tower_sessions::Session;
use tracing::info;
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::{
    extract::{Extension, Json as ReqJson},
    router::api::idp::IdpAuthRequest,
    traits::{AppState, AuthPrincipal, WebError},
    util,
};

pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(routes!(get_idp, bind).with_state(state.clone()))
        .routes(routes!(login).with_state(state.clone()))
        .routes(routes!(register).with_state(state.clone()))
        .nest(
            "/avatar",
            OpenApiRouter::from(Router::new())
                .routes(routes!(avatar::get_idp_avatar).with_state(state.clone())),
        )
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct IdpBindResponse {
    pub idp: UserIdpSummary,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct IdpResponse {
    pub idp: IdpSummary,
}

#[utoipa::path(
    get,
    path = "/",
    tag = "idp",
    params(("idp_id" = i64, Path, description = "IdP id")),
    responses(
        (status = 200, description = "IdP info", body = IdpResponse),
        (status = 404, description = "Not found", body = crate::traits::ErrorResponse)
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_idp"))]
pub async fn get_idp(
    State(s): State<Arc<AppState>>,
    Path(idp_id): Path<i64>,
) -> Result<Json<IdpResponse>, WebError> {
    let idp = enabled_idp(&s, idp_id).await?;
    Ok(Json(IdpResponse {
        idp: IdpSummary::from(&idp),
    }))
}

#[utoipa::path(
    post,
    path = "/bind",
    tag = "idp",
    params(("idp_id" = i64, Path, description = "IdP id")),
    request_body = IdpAuthRequest,
    responses(
        (status = 201, description = "IdP bound", body = IdpBindResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 409, description = "Already bound", body = crate::traits::ErrorResponse)
    )
)]
#[tracing::instrument(skip_all, fields(handler = "idp_bind"))]
pub async fn bind(
    State(s): State<Arc<AppState>>,
    Extension(ext): Extension<AuthPrincipal>,
    Path(idp_id): Path<i64>,
    ReqJson(body): ReqJson<IdpAuthRequest>,
) -> Result<(StatusCode, Json<IdpBindResponse>), WebError> {
    let operator = ext
        .operator
        .ok_or(WebError::Unauthorized(json!("unauthorized")))?;
    let idp = enabled_idp(&s, idp_id).await?;
    cds_idp::Idp::preload(idp.id, &idp.script)
        .await
        .map_err(|err| {
            tracing::warn!(error = ?err, "identity provider preload failed");
            WebError::BadRequest(json!("idp_script_invalid"))
        })?;

    let payload = cds_idp::Idp::bind(idp.id, body.params, user_map(&s, &operator).await?).await?;

    if cds_db::user_idp::find_user_idp_by_auth_key::<UserIdpView>(
        &s.db.conn,
        idp.id,
        &payload.auth_key,
    )
    .await?
    .is_some()
    {
        return Err(WebError::Conflict(json!("user_idp_already_bound")));
    }
    if cds_db::user_idp::find_user_idp_by_user_and_idp::<UserIdpView>(
        &s.db.conn,
        operator.id,
        idp.id,
    )
    .await?
    .is_some()
    {
        return Err(WebError::Conflict(json!("idp_already_bound")));
    }

    let identity = create_user_idp(
        &s.db.conn,
        &idp,
        operator.id,
        &payload,
        UserIdpSource::Binding,
    )
    .await?;
    Ok((
        StatusCode::CREATED,
        Json(IdpBindResponse {
            idp: UserIdpSummary::from(&identity),
        }),
    ))
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct IdpLoginResponse {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user: Option<UserAccountView>,
    pub registered: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub requires_registration: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pending_identity: Option<PendingIdentity>,
}

#[derive(Clone, Debug, Serialize, Deserialize, utoipa::ToSchema)]
pub struct PendingIdentity {
    pub token: String,
    pub idp_id: i64,
    /// Display hint for the prefilled address. Registration checks the cached
    /// identity.
    pub email_verified: bool,
    #[serde(default)]
    pub data: HashMap<String, String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct PendingIdentityState {
    idp_id: i64,
    #[serde(flatten)]
    identity: cds_idp::IdentityPayload,
}

#[derive(Clone, Debug, Deserialize, Validate, utoipa::ToSchema)]
#[garde(allow_unvalidated)]
pub struct IdpRegisterRequest {
    pub token: String,
    #[garde(length(min = 3, max = 20))]
    pub username: String,
    pub name: String,
    #[garde(email)]
    pub email: String,
    pub password: String,
}

#[utoipa::path(
    post,
    path = "/login",
    tag = "idp",
    params(("idp_id" = i64, Path, description = "IdP id")),
    request_body = IdpAuthRequest,
    responses(
        (status = 200, description = "Logged in through IdP", body = IdpLoginResponse),
        (status = 403, description = "Account banned or registration disabled", body = crate::traits::ErrorResponse),
        (status = 404, description = "Not found", body = crate::traits::ErrorResponse)
    )
)]
#[tracing::instrument(skip_all, fields(handler = "idp_login"))]
pub async fn login(
    Extension(request_span): Extension<tracing::Span>,
    State(s): State<Arc<AppState>>,
    session: Session,
    Path(idp_id): Path<i64>,
    ReqJson(body): ReqJson<IdpAuthRequest>,
) -> Result<Json<IdpLoginResponse>, WebError> {
    let idp = enabled_idp(&s, idp_id).await?;
    cds_idp::Idp::preload(idp.id, &idp.script)
        .await
        .map_err(|err| {
            tracing::warn!(error = ?err, "identity provider preload failed");
            WebError::BadRequest(json!("idp_script_invalid"))
        })?;
    let payload = cds_idp::Idp::login(idp.id, body.params).await?;

    if let Some(identity) = cds_db::user_idp::find_user_idp_by_auth_key::<
        cds_db::user_idp::UserIdpModel,
    >(&s.db.conn, idp.id, &payload.auth_key)
    .await?
    {
        let user = cds_db::user::find_by_id::<UserAccountView>(&s.db.conn, identity.user_id)
            .await?
            .ok_or(WebError::NotFound(json!("user_not_found")))?;
        if user.banned {
            return Err(WebError::Forbidden(json!("forbidden")));
        }
        cds_db::user_idp::update_user_idp_data(&s.db.conn, &identity, Some(json!(payload.data)))
            .await?;
        session.insert("user_id", user.id).await?;
        request_span.record("operator_kind", "user");
        request_span.record("operator_id", user.id);
        request_span.record("operator_username", user.username.as_str());
        request_span.record("auth_method", "session");
        info!(
            user_id = user.id,
            idp_id = idp.id,
            "user logged in through idp"
        );
        return Ok(Json(IdpLoginResponse {
            user: Some(user),
            registered: false,
            requires_registration: None,
            pending_identity: None,
        }));
    }

    ensure_registration_enabled(idp.registration_enabled)?;

    let token = nanoid::nanoid!();
    s.cache
        .set_with_ttl(
            format!("idp_pending:{}", token),
            PendingIdentityState {
                idp_id: idp.id,
                identity: payload.clone(),
            },
            std::time::Duration::from_secs(600),
        )
        .await?;

    Ok(Json(IdpLoginResponse {
        user: None,
        registered: false,
        requires_registration: Some(true),
        pending_identity: Some(PendingIdentity {
            token,
            idp_id: idp.id,
            email_verified: payload.email_verified,
            data: payload.data,
        }),
    }))
}

#[utoipa::path(
    post,
    path = "/register",
    tag = "idp",
    params(("idp_id" = i64, Path, description = "IdP id")),
    request_body = IdpRegisterRequest,
    responses(
        (status = 201, description = "Registered through IdP", body = crate::router::api::user::UserResponse),
        (status = 400, description = "Bad request", body = crate::traits::ErrorResponse),
        (status = 403, description = "Registration disabled", body = crate::traits::ErrorResponse),
        (status = 404, description = "Not found", body = crate::traits::ErrorResponse),
        (status = 409, description = "Conflict", body = crate::traits::ErrorResponse)
    )
)]
#[tracing::instrument(skip_all, fields(handler = "idp_register"))]
pub async fn register(
    Extension(request_span): Extension<tracing::Span>,
    State(s): State<Arc<AppState>>,
    session: Session,
    Path(idp_id): Path<i64>,
    ReqJson(mut body): ReqJson<IdpRegisterRequest>,
) -> Result<(StatusCode, Json<crate::router::api::user::UserResponse>), WebError> {
    let idp = enabled_idp(&s, idp_id).await?;
    ensure_registration_enabled(idp.registration_enabled)?;
    body.validate()
        .map_err(|_| WebError::UnprocessableEntity(json!("validation_failed")))?;

    let config = cds_db::get_config(&s.db.conn).await;
    util::email::validate_new_address(&body.email, &config.email.whitelist)?;

    let pending_key = format!("idp_pending:{}", body.token);
    let pending: Option<PendingIdentityState> = s.cache.get(&pending_key).await?;
    let pending = pending.ok_or(WebError::BadRequest(json!("invalid_or_expired_token")))?;
    ensure_pending_matches(idp.id, pending.idp_id)?;

    if cds_db::user_idp::find_user_idp_by_auth_key::<cds_db::user_idp::UserIdpModel>(
        &s.db.conn,
        idp.id,
        &pending.identity.auth_key,
    )
    .await?
    .is_some()
    {
        return Err(WebError::Conflict(json!("user_idp_already_bound")));
    }

    body.email = body.email.to_lowercase();
    if !cds_db::user::is_email_unique(&s.db.conn, &body.email).await? {
        return Err(WebError::Conflict(json!("email_already_exists")));
    }

    body.username = body.username.to_lowercase();
    if !cds_db::user::is_username_unique(&s.db.conn, 0, &body.username).await? {
        return Err(WebError::Conflict(json!("username_already_exists")));
    }

    // Keep the original expiry while the user corrects field conflicts. Only
    // the request that atomically removes this one-time key may register.
    if !s.cache.delete(&pending_key).await? {
        return Err(WebError::BadRequest(json!("invalid_or_expired_token")));
    }
    let email_verified = pending.identity.verifies_email(&body.email);
    let hashed_password = util::crypto::hash_password(body.password);
    let transaction = s.db.conn.begin().await.map_err(cds_db::DbError::from)?;

    let user = cds_db::user::create_with_email(
        &transaction,
        cds_db::user::ActiveModel {
            username: Set(body.username),
            name: Set(body.name),
            hashed_password: Set(hashed_password),
            permissions: Set(cds_db::user::registration_permissions(
                config.auth.basic_grant_policy,
            )),
            ..Default::default()
        },
        body.email,
        email_verified,
    )
    .await
    .map_err(registration_db_error)?;

    let _ = create_user_idp(
        &transaction,
        &idp,
        user.id,
        &pending.identity,
        UserIdpSource::Registration,
    )
    .await
    .map_err(registration_db_error)?;
    transaction
        .commit()
        .await
        .map_err(cds_db::DbError::from)
        .map_err(registration_db_error)?;

    session.insert("user_id", user.id).await?;
    request_span.record("operator_kind", "user");
    request_span.record("operator_id", user.id);
    request_span.record("operator_username", user.username.as_str());
    request_span.record("auth_method", "session");

    info!(
        user_id = user.id,
        username = %user.username,
        idp_id = idp.id,
        "user registered through idp"
    );

    Ok((
        StatusCode::CREATED,
        Json(crate::router::api::user::UserResponse { user }),
    ))
}

async fn enabled_idp(s: &AppState, idp_id: i64) -> Result<IdpView, WebError> {
    let idp = cds_db::idp::find_idp_by_id::<IdpView>(&s.db.conn, idp_id)
        .await?
        .ok_or(WebError::NotFound(json!("idp_not_found")))?;
    if !idp.enabled {
        return Err(WebError::NotFound(json!("idp_not_found")));
    }
    Ok(idp)
}

fn ensure_registration_enabled(enabled: bool) -> Result<(), WebError> {
    if enabled {
        Ok(())
    } else {
        Err(WebError::Forbidden(json!("idp_registration_disabled")))
    }
}

fn ensure_pending_matches(idp_id: i64, pending_idp_id: i64) -> Result<(), WebError> {
    if idp_id == pending_idp_id {
        Ok(())
    } else {
        Err(WebError::BadRequest(json!("idp_pending_mismatch")))
    }
}

fn registration_db_error(error: cds_db::DbError) -> WebError {
    if matches!(
        &error,
        cds_db::DbError::SeaORM(error)
            if matches!(error.sql_err(), Some(SqlErr::UniqueConstraintViolation(_)))
    ) {
        WebError::Conflict(json!("registration_conflict"))
    } else {
        error.into()
    }
}

async fn user_map(
    s: &AppState,
    user: &UserAccountView,
) -> Result<HashMap<String, String>, WebError> {
    let mut map = HashMap::from([
        ("id".to_string(), user.id.to_string()),
        ("username".to_string(), user.username.clone()),
        ("name".to_string(), user.name.clone()),
        ("banned".to_string(), user.banned.to_string()),
        (
            "permissions".to_string(),
            serde_json::to_string(&user.permissions)
                .map_err(|error| WebError::InternalServerError(json!(error.to_string())))?,
        ),
    ]);
    if let Some(email) = cds_db::email::find_by_user_id::<EmailView>(&s.db.conn, user.id)
        .await?
        .into_iter()
        .find(|email| email.verified)
    {
        map.insert("email".to_string(), email.email);
    }
    Ok(map)
}

async fn create_user_idp(
    conn: &impl ConnectionTrait,
    idp: &IdpView,
    user_id: i64,
    payload: &cds_idp::IdentityPayload,
    source: UserIdpSource,
) -> Result<UserIdpView, cds_db::DbError> {
    cds_db::user_idp::create_user_idp(
        conn,
        cds_db::user_idp::UserIdpActiveModel {
            id: NotSet,
            user_id: Set(user_id),
            idp_id: Set(idp.id),
            auth_key: Set(payload.auth_key.clone()),
            source: Set(source),
            data: Set(Some(json!(payload.data))),
            ..Default::default()
        },
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::{PendingIdentityState, ensure_pending_matches, ensure_registration_enabled};
    use crate::traits::WebError;

    #[test]
    fn registration_guard_is_independent_from_login() {
        assert!(ensure_registration_enabled(true).is_ok());
        assert!(matches!(
            ensure_registration_enabled(false),
            Err(WebError::Forbidden(_))
        ));
    }

    #[test]
    fn pending_identity_is_scoped_to_its_provider() {
        assert!(ensure_pending_matches(3, 3).is_ok());
        assert!(matches!(
            ensure_pending_matches(3, 4),
            Err(WebError::BadRequest(_))
        ));
    }

    #[test]
    fn cached_identity_preserves_verification_but_legacy_metadata_cannot_grant_it() {
        let mut cached = serde_json::json!({
            "idp_id": 3,
            "auth_key": "42",
            "data": {"email": "student@example.test", "email_verified": "true"}
        });
        let legacy: PendingIdentityState = serde_json::from_value(cached.clone()).unwrap();
        assert!(!legacy.identity.verifies_email("student@example.test"));

        cached["email_verified"] = serde_json::json!(true);
        let state: PendingIdentityState = serde_json::from_value(cached.clone()).unwrap();
        assert!(state.identity.verifies_email("student@example.test"));
        assert!(!state.identity.verifies_email("other@example.test"));
        assert_eq!(serde_json::to_value(state).unwrap(), cached);
    }
}
