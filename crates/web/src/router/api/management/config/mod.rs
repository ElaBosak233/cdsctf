//! HTTP routing for `config` — Axum router wiring and OpenAPI route
//! registration.

mod cluster;

/// Defines the `logo` submodule (see sibling `*.rs` files).
mod logo;

use std::sync::Arc;

use axum::{Json, Router, extract::State, middleware::from_fn};
use cds_db::{
    config::{Config, auth, captcha, cluster::Config as ClusterConfig, email, meta},
    sea_orm::TransactionTrait,
};
use cluster::UpdateClusterRequest;
use serde::{Deserialize, Serialize};
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::{
    extract::Json as ReqJson,
    middleware::auth::require_management_config,
    traits::{AppState, WebError},
    util::email::normalize_whitelist,
};

/// Builds the Axum router fragment for this module.
pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    let protected = OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(routes!(get_config).with_state(state.clone()))
        .routes(routes!(update_config).with_state(state.clone()))
        .nest("/logo", logo::router(state.clone()))
        .route_layer(from_fn(require_management_config));

    OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(routes!(get_statistics).with_state(state))
        .merge(protected)
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct AdminConfigResponse {
    pub config: AdminConfig,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct AdminConfig {
    meta: meta::Config,
    auth: auth::Config,
    email: AdminEmailConfig,
    captcha: captcha::Config,
    cluster: ClusterConfig,
    logo_hash: Option<String>,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct AdminEmailConfig {
    enabled: bool,
    host: String,
    port: u16,
    tls: email::Tls,
    username: String,
    whitelist: Vec<String>,
}

impl From<Config> for AdminConfig {
    fn from(config: Config) -> Self {
        Self {
            meta: config.meta,
            auth: config.auth,
            email: AdminEmailConfig {
                enabled: config.email.enabled,
                host: config.email.host,
                port: config.email.port,
                tls: config.email.tls,
                username: config.email.username,
                whitelist: config.email.whitelist,
            },
            captcha: config.captcha,
            cluster: config.cluster,
            logo_hash: config.logo_hash,
        }
    }
}

/// Returns config.
#[utoipa::path(
    get,
    path = "/",
    tag = "management-config",
    responses(
        (status = 200, description = "Administrative config", body = AdminConfigResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_config"))]
pub async fn get_config(
    State(s): State<Arc<AppState>>,
) -> Result<Json<AdminConfigResponse>, WebError> {
    Ok(Json(AdminConfigResponse {
        config: cds_db::config::get(&s.db.conn).await?.into(),
    }))
}

/// Each settings page submits only its own section. The logo has its own
/// endpoint.
#[derive(Debug, Deserialize, utoipa::ToSchema)]
pub struct UpdateConfigRequest {
    meta: Option<meta::Config>,
    auth: Option<UpdateAuthRequest>,
    email: Option<email::Config>,
    captcha: Option<captcha::Config>,
    cluster: Option<UpdateClusterRequest>,
}

/// The global grant dialog and the local registration switch save
/// independently.
#[derive(Debug, Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateAuthRequest {
    local_registration_enabled: Option<bool>,
    basic_grant_policy: Option<auth::BasicGrantPolicy>,
}

impl UpdateConfigRequest {
    fn apply(self, mut config: Config) -> Result<Config, WebError> {
        if let Some(meta) = self.meta {
            config.meta = meta;
        }
        if let Some(captcha) = self.captcha {
            config.captcha = captcha;
        }
        if let Some(mut email) = self.email {
            normalize_whitelist(&mut email.whitelist)?;
            config.email = email;
        }
        if let Some(auth) = self.auth {
            if let Some(enabled) = auth.local_registration_enabled {
                config.auth.local_registration_enabled = enabled;
            }
            if let Some(policy) = auth.basic_grant_policy {
                config.auth.basic_grant_policy = policy;
            }
        }
        if let Some(cluster) = self.cluster {
            config.cluster = cluster.apply(config.cluster)?;
        }
        Ok(config)
    }
}

/// Updates config.
#[utoipa::path(
    patch,
    path = "/",
    tag = "management-config",
    request_body = UpdateConfigRequest,
    responses(
        (status = 200, description = "Saved config", body = AdminConfigResponse),
        (status = 400, description = "Invalid configuration", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "update_config"))]
pub async fn update_config(
    State(s): State<Arc<AppState>>,
    ReqJson(body): ReqJson<UpdateConfigRequest>,
) -> Result<Json<AdminConfigResponse>, WebError> {
    let transaction = s.db.conn.begin().await.map_err(cds_db::DbError::from)?;
    let current = cds_db::config::get_for_update(&transaction).await?;
    let previous_policy = current.auth.basic_grant_policy;
    let updated = body.apply(current)?;
    // Only check new selections. Losing a verification source later must not
    // silently change the saved policy or block unrelated settings.
    if updated.auth.basic_grant_policy != previous_policy
        && updated.auth.basic_grant_policy == auth::BasicGrantPolicy::EmailVerification
        && !updated.email.enabled
        && !cds_db::idp::has_open_registration(&transaction).await?
    {
        return Err(WebError::BadRequest(serde_json::json!("email_disabled")));
    }
    let config = cds_db::config::save(&transaction, updated).await?;
    transaction.commit().await.map_err(cds_db::DbError::from)?;
    Ok(Json(AdminConfigResponse {
        config: config.into(),
    }))
}

#[derive(Debug, Serialize, Deserialize, utoipa::ToSchema)]
pub struct Statistics {
    pub users: u64,
    pub games: u64,
    pub challenges: ChallengeStatistics,
    pub submissions: SubmissionStatistics,
}

#[derive(Debug, Serialize, Deserialize, utoipa::ToSchema)]
pub struct ChallengeStatistics {
    pub total: u64,
    pub in_game: u64,
    pub standalone: u64,
}

#[derive(Debug, Serialize, Deserialize, utoipa::ToSchema)]
pub struct SubmissionStatistics {
    pub total: u64,
    pub solved: u64,
}

#[derive(Debug, Serialize, utoipa::ToSchema)]
pub struct StatisticsResponse {
    pub statistics: Statistics,
}

/// Returns statistics.
#[utoipa::path(
    get,
    path = "/statistics",
    tag = "management-config",
    responses(
        (status = 200, description = "Counts", body = StatisticsResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_statistics"))]
pub async fn get_statistics(
    State(s): State<Arc<AppState>>,
) -> Result<Json<StatisticsResponse>, WebError> {
    let challenges_total = cds_db::challenge::count(&s.db.conn).await?;
    let challenges_in_game = cds_db::game_challenge::count_distinct_challenges(&s.db.conn).await?;

    Ok(Json(StatisticsResponse {
        statistics: Statistics {
            users: cds_db::user::count(&s.db.conn).await?,
            games: cds_db::game::count(&s.db.conn).await?,
            challenges: ChallengeStatistics {
                total: challenges_total,
                in_game: challenges_in_game,
                standalone: challenges_total.saturating_sub(challenges_in_game),
            },
            submissions: SubmissionStatistics {
                total: cds_db::submission::count(&s.db.conn).await?,
                solved: cds_db::submission::count_correct(&s.db.conn).await?,
            },
        },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_registration_and_global_grants_can_be_saved_independently() {
        let request = |auth: serde_json::Value| {
            serde_json::from_value::<UpdateConfigRequest>(serde_json::json!({
                "auth": auth
            }))
            .unwrap()
        };
        let mut config = Config::default();
        config.email.password = "preserve".to_owned();
        config.logo_hash = Some("logo".to_owned());
        config.auth.local_registration_enabled = false;
        config.email.enabled = true;
        let saved = request(serde_json::json!({"basic_grant_policy":"email_verification"}))
            .apply(config.clone())
            .unwrap();
        assert!(!saved.auth.local_registration_enabled);
        assert_eq!(saved.email, config.email);
        assert_eq!(saved.logo_hash, config.logo_hash);

        let saved = request(serde_json::json!({"local_registration_enabled":true}))
            .apply(saved)
            .unwrap();
        assert!(saved.auth.local_registration_enabled);
        let disable_mail = serde_json::from_value::<UpdateConfigRequest>(serde_json::json!({
            "email": email::Config::default()
        }))
        .unwrap();
        let saved = disable_mail.apply(saved).unwrap();
        assert!(!saved.email.enabled);
        assert_eq!(
            saved.auth.basic_grant_policy,
            auth::BasicGrantPolicy::EmailVerification
        );
    }

    #[test]
    fn a_grant_policy_cannot_close_registration() {
        assert!(
            serde_json::from_value::<UpdateAuthRequest>(serde_json::json!({
                "basic_grant_policy": "disabled"
            }))
            .is_err()
        );
    }

    #[test]
    fn saved_cluster_access_is_returned_directly_and_survives_other_edits() {
        let patch = |json| serde_json::from_value::<UpdateConfigRequest>(json).unwrap();
        let config = patch(serde_json::json!({
            "cluster":{"traffic":"expose","public_entry":" Play.Example "}
        }))
        .apply(Config::default())
        .unwrap();
        let saved = patch(serde_json::json!({"auth":{"local_registration_enabled":false}}))
            .apply(config)
            .unwrap();
        let response = serde_json::to_value(AdminConfig::from(saved)).unwrap();
        assert_eq!(
            response["cluster"],
            serde_json::json!({
                "traffic":"expose","public_entry":"play.example"
            })
        );
    }

    #[test]
    fn admin_config_omits_smtp_password_and_can_be_saved_without_it() {
        let mut config = Config::default();
        config.email.host = "smtp.example.org".to_owned();
        config.email.password = "stored-secret".to_owned();

        let response = AdminConfigResponse {
            config: config.into(),
        };
        let json = serde_json::to_value(response).unwrap();
        assert!(json["config"]["email"].get("password").is_none());

        let request: UpdateConfigRequest = serde_json::from_value(json["config"].clone()).unwrap();
        let update = request.apply(Config::default()).unwrap();
        assert_eq!(update.email.host, "smtp.example.org");
        assert!(update.email.password.is_empty());
    }
}
