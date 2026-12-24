//! Game-scoped event delivery and short-lived, shared SSE connection leases.

mod connections;
pub mod traits;
pub mod types;

use cds_cache::Cache;
use cds_queue::{GameEvents, Queue};
pub use connections::{Connection, HEARTBEAT_INTERVAL, Lease};
use futures_util::{Stream, StreamExt as _};
use tracing::warn;
pub use traits::EventError;

use crate::types::Event;

#[derive(Debug, Clone)]
pub struct EventManager {
    events: GameEvents,
    cache: Cache,
}

pub async fn init(queue: &Queue, cache: &Cache) -> Result<EventManager, EventError> {
    Ok(EventManager {
        events: queue.game_events().await?,
        cache: cache.scoped("event"),
    })
}

impl EventManager {
    pub async fn push(&self, event: Event) -> Result<(), EventError> {
        self.events.publish(event.game_id, event).await?;
        Ok(())
    }

    /// New readers only receive live events. A returning reader supplies its
    /// own last processed SSE ID, independent of any other reader or HTTP
    /// instance.
    pub async fn subscribe(
        &self,
        game_id: i64,
        last_event_id: Option<&str>,
    ) -> Result<impl Stream<Item = Result<(String, Event), EventError>> + Send + use<>, EventError>
    {
        let start = if let Some(cursor) = last_event_id {
            let sequence = parse_cursor(game_id, cursor)?;
            let (first, last) = self.events.retained_sequences().await?;
            Some(resume_at(sequence, first, last)?)
        } else {
            None
        };
        let mut messages = self.events.subscribe(game_id, start).await?;

        Ok(async_stream::try_stream! {
            let mut expected_delivery = 1;
            while let Some(message) = messages.next().await {
                let message = message.map_err(anyhow::Error::from)?;
                let info = message.info().map_err(anyhow::Error::from_boxed)?;
                // An AckNone reader can miss in-flight deliveries on a broker
                // reconnect. Only the consumer sequence must be contiguous.
                if info.consumer_sequence != expected_delivery {
                    Err(anyhow::anyhow!("interrupted game event delivery"))?;
                }
                expected_delivery += 1;
                let sequence = info.stream_sequence;
                // A malformed or newer payload must not block every reconnect
                // at the same cursor. Never log its contents or cross game boundaries.
                match serde_json::from_slice::<Event>(&message.payload) {
                    Ok(event) if event.game_id == game_id => {
                        yield (format!("g{game_id}.{sequence}"), event);
                    }
                    _ => warn!(game_id, sequence, "ignoring invalid game event"),
                }
            }
        })
    }
}

fn parse_cursor(game_id: i64, cursor: &str) -> Result<u64, EventError> {
    cursor
        .strip_prefix(&format!("g{game_id}."))
        .filter(|seq| !seq.starts_with('0') && seq.bytes().all(|b| b.is_ascii_digit()))
        .and_then(|seq| seq.parse::<u64>().ok())
        .ok_or(EventError::InvalidCursor)
}

fn resume_at(sequence: u64, first: u64, last: u64) -> Result<u64, EventError> {
    if sequence > last {
        return Err(EventError::InvalidCursor);
    }
    let next = sequence.checked_add(1).ok_or(EventError::InvalidCursor)?;
    if next < first {
        return Err(EventError::ExpiredCursor);
    }
    Ok(next)
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use tokio::time::timeout;

    use super::*;
    use crate::types::EventPayload;

    /// Set both test URLs to exercise independent instances against isolated
    /// Valkey 9 and JetStream services. No other application state is required.
    pub(super) async fn instances() -> Option<(EventManager, EventManager, String)> {
        let cache_url = std::env::var("CDSCTF_TEST_CACHE_URL").ok()?;
        let nats_url = std::env::var("CDSCTF_TEST_NATS_URL").ok()?;
        let (host, port) = nats_url.rsplit_once(':').expect("NATS URL with port");
        let mut env = cds_env::Env::default();
        env.queue.host = host.into();
        env.queue.port = port.parse().unwrap();
        env.cache.url = cache_url;
        env.cache.key_prefix = format!("cds-event-test-{}", nanoid::nanoid!());
        let open = async || {
            let queue = cds_queue::init(&env).await.unwrap();
            let cache = cds_cache::init(&env).await.unwrap();
            init(&queue, &cache).await.unwrap()
        };
        Some((open().await, open().await, env.cache.key_prefix))
    }

    #[tokio::test]
    async fn resume_preserves_the_event_id_and_rejects_misrouted_payloads() {
        let Some((a, b, _)) = instances().await else {
            return;
        };
        let game_id = 400_001 + i64::from(std::process::id());
        let first = Event::new(game_id, EventPayload::NoticeDeleted { notice_id: 1 });
        let next = Event::new(game_id, EventPayload::NoticeDeleted { notice_id: 2 });
        let cursor = {
            let stream = a.subscribe(game_id, None).await.unwrap();
            tokio::pin!(stream);
            let mut misrouted = first.clone();
            misrouted.game_id += 1;
            b.events.publish(game_id, misrouted).await.unwrap();
            b.push(first.clone()).await.unwrap();
            let (cursor, received) = timeout(Duration::from_secs(3), stream.next())
                .await
                .unwrap()
                .unwrap()
                .unwrap();
            assert_eq!(received, first);
            cursor
        };
        a.push(next.clone()).await.unwrap();
        let resumed = b.subscribe(game_id, Some(&cursor)).await.unwrap();
        tokio::pin!(resumed);
        let (new_cursor, received) = timeout(Duration::from_secs(3), resumed.next())
            .await
            .unwrap()
            .unwrap()
            .unwrap();
        assert_eq!(received, next);
        assert_ne!(new_cursor, cursor);
    }

    #[test]
    fn cursor_is_canonical_and_bound_to_one_game() {
        assert_eq!(parse_cursor(42, "g42.123").unwrap(), 123);
        for cursor in [
            "",
            "123",
            "g43.123",
            "g042.123",
            "g42.",
            "g42.0",
            "g42.012",
            "g42.+1",
            "g42.-1",
            "g42.1.2",
            "g42.18446744073709551616",
        ] {
            assert!(
                matches!(parse_cursor(42, cursor), Err(EventError::InvalidCursor)),
                "{cursor}"
            );
        }
    }

    #[test]
    fn resume_checks_the_next_required_stream_sequence() {
        assert_eq!(resume_at(9, 10, 20).unwrap(), 10);
        assert_eq!(resume_at(20, 10, 20).unwrap(), 21);
        assert!(matches!(
            resume_at(8, 10, 20),
            Err(EventError::ExpiredCursor)
        ));
        assert!(matches!(
            resume_at(21, 10, 20),
            Err(EventError::InvalidCursor)
        ));
        assert!(matches!(
            resume_at(u64::MAX, 1, u64::MAX),
            Err(EventError::InvalidCursor)
        ));
    }
}
