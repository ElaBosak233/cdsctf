//! Network policy settings and synchronization.
use std::sync::Arc;

use axum::{Json, extract::State};
use cds_cluster::network::NetworkStatus;
use cds_db::config::cluster::NetworkConfig;
use serde::Deserialize;

use crate::{
    extract::{Extension, Json as ReqJson},
    traits::{AppState, AuthPrincipal, WebError},
};

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct UpdateNetworkRequest {
    revision: u64,
    excluded_cidrs: Vec<String>,
    builtin_exceptions: Option<Vec<String>>,
    ipv6: bool,
}

impl UpdateNetworkRequest {
    fn into_settings(self, current: &NetworkConfig) -> NetworkConfig {
        NetworkConfig {
            revision: self.revision,
            excluded_cidrs: self.excluded_cidrs,
            builtin_exceptions: self
                .builtin_exceptions
                .unwrap_or_else(|| current.builtin_exceptions.clone()),
            ipv6: self.ipv6,
        }
    }
}

#[utoipa::path(
    get, path = "/network", tag = "management-cluster",
    responses((status = 200, description = "Desired settings and live policy state", body = NetworkStatus))
)]
#[tracing::instrument(skip_all, fields(handler = "get_network"))]
pub(super) async fn get_network(
    State(s): State<Arc<AppState>>,
) -> Result<Json<NetworkStatus>, WebError> {
    Ok(Json(s.cluster.network_status(&s.db).await?))
}

#[utoipa::path(
    patch, path = "/network", tag = "management-cluster", request_body = UpdateNetworkRequest,
    responses(
        (status = 200, description = "Settings saved, including synchronization status", body = NetworkStatus),
        (status = 400, description = "Invalid exclusion list", body = crate::traits::ErrorResponse),
        (status = 409, description = "Network settings revision changed", body = crate::traits::ErrorResponse)
    )
)]
#[tracing::instrument(skip_all, fields(handler = "update_network", user_id = principal.operator.as_ref().map(|u| u.id)))]
pub(super) async fn update_network(
    State(s): State<Arc<AppState>>,
    Extension(principal): Extension<AuthPrincipal>,
    ReqJson(body): ReqJson<UpdateNetworkRequest>,
) -> Result<Json<NetworkStatus>, WebError> {
    match s
        .cluster
        .update_network(&s.db, |current| body.into_settings(current))
        .await
    {
        Ok(status) => Ok(Json(status)),
        Err(cds_db::DbError::BadRequest(code)) => {
            Err(WebError::BadRequest(serde_json::json!(code)))
        }
        Err(error) => Err(error.into()),
    }
}

#[utoipa::path(
    post, path = "/network/sync", tag = "management-cluster",
    responses((status = 200, description = "Synchronization result", body = NetworkStatus))
)]
#[tracing::instrument(skip_all, fields(handler = "sync_network", user_id = principal.operator.as_ref().map(|u| u.id)))]
pub(super) async fn sync_network(
    State(s): State<Arc<AppState>>,
    Extension(principal): Extension<AuthPrincipal>,
) -> Result<Json<NetworkStatus>, WebError> {
    let result = s.cluster.sync_network(&s.db).await?;
    tracing::info!(
        revision = result.settings.revision,
        synced = result.baseline_synced && result.allowed_synced,
        "requested challenge network synchronization"
    );
    Ok(Json(result))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn network_request_only_accepts_versioned_settings() {
        let mut request = serde_json::json!({"excluded_cidrs": [], "ipv6": false});
        assert!(serde_json::from_value::<UpdateNetworkRequest>(request.clone()).is_err());
        request["revision"] = 1.into();
        let current = NetworkConfig {
            revision: 1,
            builtin_exceptions: vec!["192.168.0.10/32".into()],
            ..Default::default()
        };
        let settings = |value| {
            serde_json::from_value::<UpdateNetworkRequest>(value)
                .unwrap()
                .into_settings(&current)
        };
        assert_eq!(settings(request.clone()), current);
        request["builtin_exceptions"] = serde_json::json!([]);
        assert!(settings(request.clone()).builtin_exceptions.is_empty());
        request["builtin_exceptions"] = serde_json::json!(["10.1.2.3/32"]);
        assert_eq!(
            settings(request.clone()).builtin_exceptions,
            ["10.1.2.3/32"]
        );
        for field in [
            "fixed",
            "discovered",
            "baseline_synced",
            "public_entry",
            "traffic",
        ] {
            let mut invalid = request.clone();
            invalid[field] = serde_json::Value::Null;
            assert!(serde_json::from_value::<UpdateNetworkRequest>(invalid).is_err());
        }
    }
}
