//! One expiring Valkey hash field per live HTTP stream, shared by every API
//! instance.

use std::{collections::HashMap, time::Duration};

use cds_cache::redis::{self, AsyncCommands, aio::ConnectionManager};
use futures_util::{Stream, StreamExt as _};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use tracing::warn;

use crate::{EventError, EventManager};

pub const HEARTBEAT_INTERVAL: Duration = Duration::from_secs(15);
const LEASE_SECONDS: u64 = 3 * HEARTBEAT_INTERVAL.as_secs();
const CONNECTION_LIMIT: usize = 32;

// Valkey 9 HLEN can still count expired fields awaiting physical cleanup.
// Count only live HKEYS in this small, bounded hash and register atomically.
// FNX prevents a collision from replacing a different request's connection.
const REGISTER: &str = r#"
if #redis.call('HKEYS', KEYS[1]) >= tonumber(ARGV[1]) then
    return -1
end
return redis.call('HSETEX', KEYS[1], 'FNX', 'EX', ARGV[2], 'FIELDS', 1, ARGV[3], ARGV[4])
"#;

#[derive(Clone, Debug, Serialize, Deserialize, utoipa::ToSchema)]
pub struct Connection {
    // The hash field is the authoritative id. Omit it from the stored value.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub id: String,
    pub client: Option<String>,
    pub ip: String,
    #[serde(with = "time::serde::rfc3339")]
    pub connected_at: OffsetDateTime,
    pub types: Option<Vec<String>>,
}

impl EventManager {
    fn clients_key(&self, game_id: i64) -> String {
        self.cache.key(format!("{{{game_id}}}:clients"))
    }

    fn changes_channel(&self, game_id: i64) -> String {
        self.cache.key(format!("{{{game_id}}}:changed"))
    }

    pub async fn register(
        &self,
        game_id: i64,
        client: Option<String>,
        ip: String,
        types: Option<Vec<String>>,
    ) -> Result<Lease, EventError> {
        let key = self.clients_key(game_id);
        let id = format!("conn_{}", nanoid::nanoid!());
        let details = Connection {
            id: String::new(),
            client,
            ip,
            connected_at: OffsetDateTime::now_utc(),
            types,
        };
        let mut connection = self.cache.connection();
        let registered: i64 = redis::Script::new(REGISTER)
            .key(&key)
            .arg(CONNECTION_LIMIT)
            .arg(LEASE_SECONDS)
            .arg(&id)
            .arg(serde_json::to_vec(&details)?)
            .invoke_async(&mut connection)
            .await?;
        match registered {
            1 => Ok(Lease {
                connection,
                key,
                id,
            }),
            -1 => Err(EventError::ConnectionLimit),
            _ => Err(anyhow::anyhow!("unable to allocate a unique connection id").into()),
        }
    }

    pub async fn connections(&self, game_id: i64) -> Result<Vec<Connection>, EventError> {
        let mut conn = self.cache.connection();
        let records: HashMap<String, Vec<u8>> = conn.hgetall(self.clients_key(game_id)).await?;
        let mut clients = Vec::with_capacity(records.len());
        for (id, value) in records {
            let mut details: Connection = serde_json::from_slice(&value)?;
            details.id = id;
            clients.push(details);
        }
        clients.sort_by_key(|client| client.connected_at);
        Ok(clients)
    }

    /// Only a hint to recheck authorization. Never publish a token or digest.
    pub async fn notify_changed(&self, game_id: i64) -> Result<(), EventError> {
        let mut conn = self.cache.connection();
        let _: usize = conn
            .publish(self.changes_channel(game_id), "changed")
            .await?;
        Ok(())
    }

    /// A dedicated subscription is tied to the response stream's lifetime.
    pub async fn changes(
        &self,
        game_id: i64,
    ) -> Result<impl Stream<Item = ()> + Send + use<>, EventError> {
        let pubsub = tokio::time::timeout(Duration::from_secs(5), async {
            let mut pubsub = self.cache.client().get_async_pubsub().await?;
            pubsub.subscribe(self.changes_channel(game_id)).await?;
            Ok::<_, redis::RedisError>(pubsub)
        })
        .await
        .map_err(anyhow::Error::from)??;
        Ok(pubsub.into_on_message().map(|_| ()))
    }
}

/// The HTTP stream owns this lease and renews it at each heartbeat. No detached
/// task may continue renewing a disconnected or expired client.
#[must_use = "dropping the lease removes the connection from the online list"]
pub struct Lease {
    connection: ConnectionManager,
    key: String,
    id: String,
}

impl Lease {
    pub async fn renew(&self) -> Result<(), EventError> {
        let result: Vec<i64> = redis::cmd("HEXPIRE")
            .arg(&self.key)
            .arg(LEASE_SECONDS)
            .arg("FIELDS")
            .arg(1)
            .arg(&self.id)
            .query_async(&mut self.connection.clone())
            .await?;
        if result != [1] {
            return Err(EventError::LeaseExpired);
        }
        Ok(())
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        // A crashed or shutting-down instance can leave only a bounded lease.
        if let Ok(runtime) = tokio::runtime::Handle::try_current() {
            let mut connection = self.connection.clone();
            let key = self.key.clone();
            let id = self.id.clone();
            runtime.spawn(async move {
                if let Err(error) = connection.hdel::<_, _, usize>(key, id).await {
                    warn!(
                        ?error,
                        "failed to remove event connection, awaiting lease expiry"
                    );
                }
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use futures_util::future::join_all;
    use tokio::time::{sleep, timeout};

    use super::*;

    /// Run against isolated Valkey 9 and JetStream instances. Each test owns
    /// its namespace, and only the leases it created may be expired or removed.
    #[tokio::test]
    async fn leases_and_change_notifications_are_shared_between_instances() {
        let Some((first, second, prefix)) = crate::tests::instances().await else {
            return;
        };
        let game = 300_001;
        assert_eq!(
            first.clients_key(game),
            format!("{prefix}:event:{{300001}}:clients")
        );
        assert_eq!(
            first.changes_channel(game),
            format!("{prefix}:event:{{300001}}:changed")
        );
        let changes = first.changes(game).await.unwrap();
        tokio::pin!(changes);
        second.notify_changed(game + 1).await.unwrap();
        assert!(
            timeout(Duration::from_millis(100), changes.next())
                .await
                .is_err()
        );
        second.notify_changed(game).await.unwrap();
        assert_eq!(
            timeout(Duration::from_secs(2), changes.next())
                .await
                .unwrap(),
            Some(())
        );

        let register = async |manager: &EventManager| {
            manager
                .register(
                    game,
                    Some("bot".to_owned()),
                    "192.0.2.1".to_owned(),
                    Some(vec!["notice.published".to_owned()]),
                )
                .await
        };
        let old = register(&first).await.unwrap();
        let current = register(&second).await.unwrap();
        let clients = first.connections(game).await.unwrap();
        assert_eq!(clients.len(), 2);
        assert_ne!(clients[0].id, clients[1].id);
        assert_eq!(clients[0].client.as_deref(), Some("bot"));
        assert_eq!(clients[0].types.as_ref().unwrap(), &["notice.published"]);
        assert!(second.connections(game + 1).await.unwrap().is_empty());
        drop(old);
        timeout(Duration::from_secs(2), async {
            while first.connections(game).await.unwrap().len() != 1 {
                sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .unwrap();
        assert_eq!(second.connections(game).await.unwrap()[0].id, current.id);
        current.renew().await.unwrap();

        // Expire the field early to simulate a missed heartbeat after a crash.
        let expired: Vec<i64> = redis::cmd("HPEXPIRE")
            .arg(&current.key)
            .arg(1)
            .arg("FIELDS")
            .arg(1)
            .arg(&current.id)
            .query_async(&mut second.cache.connection())
            .await
            .unwrap();
        assert_eq!(expired, [1]);
        sleep(Duration::from_millis(30)).await;
        assert!(matches!(
            current.renew().await,
            Err(EventError::LeaseExpired)
        ));
        assert!(first.connections(game).await.unwrap().is_empty());

        let registrations = join_all(
            (0..CONNECTION_LIMIT + 1).map(|i| register(if i % 2 == 0 { &first } else { &second })),
        )
        .await;
        assert_eq!(
            registrations.iter().filter(|r| r.is_ok()).count(),
            CONNECTION_LIMIT
        );
        assert_eq!(
            registrations
                .iter()
                .filter(|r| matches!(r, Err(EventError::ConnectionLimit)))
                .count(),
            1
        );
    }
}
