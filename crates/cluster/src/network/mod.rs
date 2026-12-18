//! Synchronize the configured challenge egress rules with Kubernetes.
mod policy;

use std::time::Duration;

use cds_db::{
    DB, DbError,
    config::{
        self,
        cluster::{Config, NetworkConfig},
    },
    sea_orm::TransactionTrait,
};
use policy::Snapshot;
use serde::Serialize;
use tokio::time::{sleep, timeout};
use tracing::{info, warn};

use crate::Cluster;

const SYNC_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Serialize, utoipa::ToSchema)]
pub struct NetworkStatus {
    #[serde(flatten)]
    pub settings: NetworkConfig,
    pub fixed: Vec<String>,
    pub discovered: Vec<String>,
    pub conflicts: Vec<String>,
    pub baseline_synced: bool,
    pub allowed_synced: bool,
    pub ipv4_ready: bool,
    pub ipv6_ready: bool,
    pub affected_instances: Option<usize>,
}

impl Snapshot {
    fn unavailable() -> Self {
        Self {
            fixed: policy::FIXED.iter().map(|s| s.to_string()).collect(),
            discovered: vec![],
            conflicts: vec!["discovery:unavailable".into()],
            baseline_synced: false,
            allowed_synced: false,
            ipv4_ready: false,
            ipv6_ready: false,
        }
    }

    fn status(self, settings: NetworkConfig, affected_instances: Option<usize>) -> NetworkStatus {
        NetworkStatus {
            settings,
            fixed: self.fixed,
            discovered: self.discovered,
            conflicts: self.conflicts,
            baseline_synced: self.baseline_synced,
            allowed_synced: self.allowed_synced,
            ipv4_ready: self.ipv4_ready,
            ipv6_ready: self.ipv6_ready,
            affected_instances,
        }
    }
}

// Check the revision and resolve omitted fields under the same row lock as
// other settings in the shared configuration document.
async fn save_settings(
    db: &DB,
    settings: impl FnOnce(&NetworkConfig) -> NetworkConfig,
) -> Result<(), DbError> {
    let tx = db.conn.begin().await?;
    let mut site = config::get_for_update(&tx).await?;
    let current = &mut site.cluster.network;
    let next = settings(current);
    let revision = current.revision;
    update(current, next)?;
    if current.revision != revision {
        config::save(&tx, site).await?;
    }
    tx.commit().await?;
    Ok(())
}

pub(super) async fn initialize(cluster: &Cluster, db: &DB) -> Result<(), DbError> {
    cluster.apply_policies(db).await?;
    let (cluster, db) = (cluster.clone(), db.clone());
    tokio::spawn(async move {
        loop {
            sleep(Duration::from_secs(60)).await;
            if let Err(error) = cluster.repair_drift(&db).await {
                warn!(?error, "failed to reconcile challenge networking");
            }
        }
    });
    Ok(())
}

fn update(current: &mut NetworkConfig, mut next: NetworkConfig) -> Result<(), DbError> {
    if current.revision != next.revision {
        return Err(DbError::Conflict("network_revision_conflict".into()));
    }
    if next.excluded_cidrs.len() > 256 && next.excluded_cidrs.len() > current.excluded_cidrs.len() {
        return Err(DbError::BadRequest("invalid_network_cidrs".into()));
    }
    next.excluded_cidrs = policy::normalize(&next.excluded_cidrs)
        .map_err(|_| DbError::BadRequest("invalid_network_cidrs".into()))?;
    next.builtin_exceptions = policy::normalize_exceptions(&next.builtin_exceptions)
        .map_err(|_| DbError::BadRequest("invalid_builtin_exceptions".into()))?;
    if &next != current {
        next.revision = current
            .revision
            .checked_add(1)
            .ok_or_else(|| DbError::Conflict("network_revision_conflict".into()))?;
        info!(before = ?current, after = ?next, "updating challenge network settings");
        *current = next;
    }
    Ok(())
}

impl Cluster {
    async fn snapshot(&self, config: &Config, apply: bool) -> Snapshot {
        let request = policy::reconcile(
            &self.client,
            &self.namespace,
            config,
            apply,
            self.api_host.as_deref(),
        );
        match timeout(SYNC_TIMEOUT, request).await {
            Ok(Ok(snapshot)) => return snapshot,
            Ok(Err(error)) => warn!(?error, apply, "cannot reconcile challenge network policies"),
            Err(_) => warn!(apply, "challenge network policy request timed out"),
        }
        Snapshot::unavailable()
    }

    // Only writers take this cross-replica lock, and only for a bounded
    // reconciliation. Reload settings under lock to avoid applying an old
    // revision after a newer one has been saved.
    async fn apply_policies(&self, db: &DB) -> Result<(Config, Snapshot), DbError> {
        let tx = db.conn.begin().await?;
        let config = config::get_for_update(&tx).await?.cluster;
        let snapshot = self.snapshot(&config, true).await;
        tx.commit().await?;
        Ok((config, snapshot))
    }

    async fn repair_drift(&self, db: &DB) -> Result<(), DbError> {
        let config = config::get(&db.conn).await?.cluster;
        let snapshot = self.snapshot(&config, false).await;
        if !snapshot.baseline_synced || !snapshot.allowed_synced {
            self.apply_policies(db).await?;
        }
        Ok(())
    }

    async fn affected(&self) -> Option<usize> {
        timeout(
            Duration::from_secs(3),
            self.get_active_pods_by_label("cds/internet=true"),
        )
        .await
        .ok()?
        .ok()
        .map(|pods| pods.len())
    }

    pub async fn network_status(&self, db: &DB) -> Result<NetworkStatus, DbError> {
        let config = config::get(&db.conn).await?.cluster;
        let (snapshot, count) = tokio::join!(self.snapshot(&config, false), self.affected());
        Ok(snapshot.status(config.network, count))
    }

    pub async fn sync_network(&self, db: &DB) -> Result<NetworkStatus, DbError> {
        let (applied, count) = tokio::join!(self.apply_policies(db), self.affected());
        let (config, snapshot) = applied?;
        Ok(snapshot.status(config.network, count))
    }

    pub async fn update_network(
        &self,
        db: &DB,
        settings: impl FnOnce(&NetworkConfig) -> NetworkConfig,
    ) -> Result<NetworkStatus, DbError> {
        save_settings(db, settings).await?;
        self.sync_network(db).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_exceptions_are_revisioned_and_invalid_changes_are_atomic() {
        let mut config = NetworkConfig::default();
        let mut next = NetworkConfig {
            builtin_exceptions: vec!["10.1.2.3/32".into(), "10.1.2.3/32".into()],
            ..Default::default()
        };
        update(&mut config, next.clone()).unwrap();
        assert_eq!(config.builtin_exceptions, ["10.1.2.3/32"]);
        assert_eq!(config.revision, 1);
        next.revision = 1;
        update(&mut config, next.clone()).unwrap();
        assert_eq!(config.revision, 1);
        next.builtin_exceptions = vec!["0.0.0.0/0".into()];
        assert!(matches!(update(&mut config, next.clone()),
            Err(DbError::BadRequest(code)) if code == "invalid_builtin_exceptions"));
        assert_eq!(config.builtin_exceptions, ["10.1.2.3/32"]);
        next.builtin_exceptions.clear();
        update(&mut config, next).unwrap();
        assert_eq!(
            config,
            NetworkConfig {
                revision: 2,
                ..Default::default()
            }
        );
    }

    #[test]
    fn concurrent_edits_and_invalid_lists_cannot_overwrite_saved_rules() {
        let mut config = NetworkConfig::default();
        let mut first = NetworkConfig {
            excluded_cidrs: vec!["192.0.2.4/24".into()],
            ..Default::default()
        };
        update(&mut config, first.clone()).unwrap();
        let saved = config.clone();
        assert!(matches!(
            update(&mut config, first.clone()),
            Err(DbError::Conflict(_))
        ));
        first.revision = 1;
        update(&mut config, first.clone()).unwrap();
        first.excluded_cidrs = vec!["not a cidr".into()];
        assert!(matches!(
            update(&mut config, first),
            Err(DbError::BadRequest(_))
        ));
        assert_eq!(config, saved);
        assert_eq!(config.revision, 1);
    }

    #[test]
    fn unavailable_cluster_still_reports_settings_and_sync_state() {
        let status = Snapshot::unavailable().status(NetworkConfig::default(), None);
        let value = serde_json::to_value(status).unwrap();
        assert_eq!(value["revision"], 0);
        assert_eq!(value["baseline_synced"], false);
        assert_eq!(value["allowed_synced"], false);
        assert_eq!(value["conflicts"][0], "discovery:unavailable");
        assert!(value["affected_instances"].is_null());
    }

    #[tokio::test]
    #[ignore = "requires CDS_TEST_DATABASE_URL pointing to PostgreSQL"]
    async fn concurrent_network_writes_preserve_the_latest_revision_and_unrelated_settings() {
        use cds_db::sea_orm::{ConnectOptions, ConnectionTrait, Database};
        let url = std::env::var("CDS_TEST_DATABASE_URL").unwrap();
        let database = Database::connect(&url).await.unwrap();
        let schema = format!("network_test_{}", uuid::Uuid::new_v4().simple());
        database
            .execute_unprepared(&format!("CREATE SCHEMA {schema}"))
            .await
            .unwrap();
        let mut options = ConnectOptions::new(url);
        options.set_schema_search_path(&schema).max_connections(4);
        let db = DB {
            conn: Database::connect(options).await.unwrap(),
        };
        db.conn
            .execute_unprepared(
                "CREATE TABLE configs (id BOOLEAN PRIMARY KEY, data JSONB NOT NULL)",
            )
            .await
            .unwrap();
        let mut initial = config::Config::default();
        initial.email.password = "preserve-me".into();
        config::save(&db.conn, initial).await.unwrap();

        let change = |cidr: &'static str| {
            save_settings(&db, move |_| NetworkConfig {
                excluded_cidrs: vec![cidr.into()],
                builtin_exceptions: vec!["10.20.30.40/32".into()],
                ..Default::default()
            })
        };
        let (one, two) = tokio::join!(change("192.0.2.0/25"), change("192.0.2.128/25"));
        let winner = match (one, two) {
            (Ok(()), Err(DbError::Conflict(_))) => "192.0.2.0/25",
            (Err(DbError::Conflict(_)), Ok(())) => "192.0.2.128/25",
            other => panic!("expected one successful edit and one conflict: {other:?}"),
        };
        let saved = config::get(&db.conn).await.unwrap();
        assert_eq!(saved.email.password, "preserve-me");
        assert_eq!(saved.cluster.network.revision, 1);
        assert_eq!(saved.cluster.network.excluded_cidrs, [winner]);
        assert_eq!(saved.cluster.network.builtin_exceptions, ["10.20.30.40/32"]);
        db.conn.close().await.unwrap();
        database
            .execute_unprepared(&format!("DROP SCHEMA {schema} CASCADE"))
            .await
            .unwrap();
    }
}
