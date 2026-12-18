//! Manage how players connect to challenge instances.
use std::sync::Arc;

use axum::{Json, extract::State};
use cds_db::{
    config::{
        self,
        cluster::{Config, Traffic},
    },
    sea_orm::TransactionTrait,
};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{
    extract::{Extension, Json as ReqJson},
    traits::{AppState, AuthPrincipal, WebError},
    util::cluster::normalize_public_entry,
};

#[derive(Serialize, utoipa::ToSchema)]
pub(super) struct ClusterAccess {
    traffic: Traffic,
    public_entry: Option<String>,
}

impl From<Config> for ClusterAccess {
    fn from(config: Config) -> Self {
        Self {
            traffic: config.traffic,
            public_entry: config.public_entry,
        }
    }
}

#[utoipa::path(
    get, path = "/access", tag = "management-cluster",
    responses((status = 200, description = "Instance access settings", body = ClusterAccess))
)]
#[tracing::instrument(skip_all, fields(handler = "get_access"))]
pub(super) async fn get_access(
    State(s): State<Arc<AppState>>,
) -> Result<Json<ClusterAccess>, WebError> {
    Ok(Json(config::get(&s.db.conn).await?.cluster.into()))
}

#[derive(Debug, Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct UpdateClusterAccessRequest {
    traffic: Traffic,
    /// Omit to retain the saved address. An explicit null clears it.
    #[serde(default, with = "serde_with::rust::double_option")]
    #[schema(value_type = Option<String>)]
    public_entry: Option<Option<String>>,
}

impl UpdateClusterAccessRequest {
    fn apply(self, mut config: Config) -> Result<Config, WebError> {
        config.traffic = self.traffic;
        config.public_entry = self
            .public_entry
            .unwrap_or(config.public_entry)
            .as_deref()
            .map(normalize_public_entry)
            .transpose()?;
        if config.traffic == Traffic::Expose && config.public_entry.is_none() {
            return Err(WebError::BadRequest(json!("invalid_public_entry")));
        }
        Ok(config)
    }
}

#[utoipa::path(
    patch, path = "/access", tag = "management-cluster", request_body = UpdateClusterAccessRequest,
    responses(
        (status = 200, description = "Saved instance access settings", body = ClusterAccess),
        (status = 400, description = "Invalid access settings", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "update_access", user_id = principal.operator.as_ref().map(|u| u.id)))]
pub(super) async fn update_access(
    State(s): State<Arc<AppState>>,
    Extension(principal): Extension<AuthPrincipal>,
    ReqJson(body): ReqJson<UpdateClusterAccessRequest>,
) -> Result<Json<ClusterAccess>, WebError> {
    let transaction = s.db.conn.begin().await.map_err(cds_db::DbError::from)?;
    let mut current = config::get_for_update(&transaction).await?;
    let previous_entry = current.cluster.public_entry.clone();
    current.cluster = body.apply(current.cluster)?;
    let saved = config::save(&transaction, current).await?;
    transaction.commit().await.map_err(cds_db::DbError::from)?;

    // The public NodePort address is also a protected egress destination.
    // A failed refresh is retried by the reconciler and surfaced in Network.
    if saved.cluster.public_entry != previous_entry
        && let Err(error) = s.cluster.sync_network(&s.db).await
    {
        tracing::warn!(?error, "failed to synchronize public address protection");
    }
    Ok(Json(saved.cluster.into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_hosts_without_url_components() {
        for invalid in [
            "",
            "0.0.0.0",
            "::",
            "999.168.1.2",
            "https://node",
            "host:80",
            "node/path",
            "foo@host",
            "*.example.com",
            "bad host",
            "[::1]:80",
        ] {
            assert!(normalize_public_entry(invalid).is_err(), "{invalid}");
        }
        assert_eq!(
            normalize_public_entry(" CTF.Example ").unwrap(),
            "ctf.example"
        );
        assert_eq!(
            normalize_public_entry("[2001:db8::1]").unwrap(),
            "2001:db8::1"
        );
        assert_eq!(normalize_public_entry("192.0.2.1").unwrap(), "192.0.2.1");
    }

    #[test]
    fn node_port_requires_a_host_and_mode_changes_keep_the_address() {
        let patch = |json| serde_json::from_value::<UpdateClusterAccessRequest>(json).unwrap();
        let expose = || patch(json!({"traffic":"expose"}));
        assert!(matches!(expose().apply(Config::default()),
            Err(WebError::BadRequest(code)) if code == "invalid_public_entry"));
        let config = patch(json!({"traffic":"proxy","public_entry":"node.example"}))
            .apply(Config::default())
            .unwrap();
        let config = expose().apply(config).unwrap();
        assert_eq!(config.traffic, Traffic::Expose);
        assert!(
            patch(json!({"traffic":"expose","public_entry":null}))
                .apply(config.clone())
                .is_err()
        );
        let config = patch(json!({"traffic":"proxy"})).apply(config).unwrap();
        assert_eq!(config.traffic, Traffic::Proxy);
        assert_eq!(config.public_entry.as_deref(), Some("node.example"));
        let config = patch(json!({"traffic":"proxy","public_entry":null}))
            .apply(config)
            .unwrap();
        assert_eq!(config, Config::default());
    }

    #[test]
    fn access_is_a_flat_projection_and_preserves_network_state() {
        let mut current = Config::default();
        current.network.builtin_exceptions = vec!["10.0.0.5/32".into()];
        let patch: UpdateClusterAccessRequest = serde_json::from_value(json!({
            "traffic":"expose", "public_entry":" Play.Example "
        }))
        .unwrap();
        let saved = patch.apply(current.clone()).unwrap();
        assert_eq!(saved.network, current.network);
        assert_eq!(
            serde_json::to_value(ClusterAccess::from(saved)).unwrap(),
            json!({"traffic":"expose","public_entry":"play.example"})
        );
        assert_eq!(
            serde_json::to_value(ClusterAccess::from(Config::default())).unwrap(),
            json!({"traffic":"proxy","public_entry":null})
        );
    }

    #[test]
    fn access_requires_traffic_and_rejects_unrelated_fields() {
        for invalid in [
            json!({"public_entry":"node.example"}),
            json!({"traffic":null}),
            json!({"traffic":"proxy","namespace":"other"}),
            json!({"traffic":"proxy","network":{}}),
            json!({"traffic":"proxy","cluster":{}}),
        ] {
            assert!(serde_json::from_value::<UpdateClusterAccessRequest>(invalid).is_err());
        }
    }
}
