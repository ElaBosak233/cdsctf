//! Retained game events. Each HTTP connection gets an independent reader.

use std::time::Duration;

use async_nats::jetstream::{
    consumer::{AckPolicy, DeliverPolicy, pull},
    stream::{self, RetentionPolicy},
};
use serde::Serialize;

use crate::{Queue, traits::QueueError};

const STREAM: &str = "CDS_GAME_EVENTS";
const SUBJECT_PREFIX: &str = "cds.event.game";
const RETENTION: Duration = Duration::from_secs(24 * 60 * 60);
const MAX_BYTES: i64 = 256 * 1024 * 1024;

#[derive(Clone, Debug)]
pub struct GameEvents {
    queue: Queue,
    stream: stream::Stream,
}

impl Queue {
    /// Ensure the stream exists before the first publisher or reader starts.
    pub async fn game_events(&self) -> Result<GameEvents, QueueError> {
        let stream = self
            .jet_stream
            .get_or_create_stream(stream::Config {
                name: STREAM.to_owned(),
                subjects: vec![format!("{SUBJECT_PREFIX}.*")],
                retention: RetentionPolicy::Limits,
                max_age: RETENTION,
                max_bytes: MAX_BYTES,
                ..Default::default()
            })
            .await?;
        Ok(GameEvents {
            queue: self.clone(),
            stream,
        })
    }
}

fn subject(game_id: i64) -> String {
    format!("{SUBJECT_PREFIX}.{game_id}")
}

impl GameEvents {
    pub async fn publish(&self, game_id: i64, event: impl Serialize) -> Result<(), QueueError> {
        self.queue.publish(&subject(game_id), event, None).await
    }

    /// Stream sequences are global, so gaps between two events in one game are
    /// normal.
    pub async fn retained_sequences(&self) -> Result<(u64, u64), QueueError> {
        let mut stream = self.stream.clone();
        let state = &stream.info().await?.state;
        Ok((state.first_sequence, state.last_sequence))
    }

    /// The same consumer handles backlog and live messages without a handoff
    /// gap. JetStream reclaims it after its last outstanding pull request
    /// expires.
    pub async fn subscribe(
        &self,
        game_id: i64,
        start_sequence: Option<u64>,
    ) -> Result<pull::Stream, QueueError> {
        let deliver_policy = match start_sequence {
            Some(start_sequence) => DeliverPolicy::ByStartSequence { start_sequence },
            None => DeliverPolicy::New,
        };
        let consumer = self
            .stream
            .create_consumer(pull::Config {
                filter_subject: subject(game_id),
                deliver_policy,
                ack_policy: AckPolicy::None,
                inactive_threshold: Duration::from_secs(60),
                ..Default::default()
            })
            .await?;
        Ok(consumer
            .stream()
            .max_messages_per_batch(10)
            .expires(Duration::from_secs(30))
            .heartbeat(Duration::from_secs(10))
            .messages()
            .await?)
    }
}

#[cfg(test)]
mod tests {
    use async_nats::jetstream;
    use futures_util::StreamExt as _;
    use tokio::time::timeout;

    use super::*;

    async fn receive(reader: &mut pull::Stream, expected: &str) -> u64 {
        let message = timeout(Duration::from_secs(3), reader.next())
            .await
            .expect("timed out waiting for game event")
            .unwrap()
            .unwrap();
        assert_eq!(
            serde_json::from_slice::<String>(&message.payload).unwrap(),
            expected
        );
        message.info().unwrap().stream_sequence
    }

    /// Run against an isolated JetStream server with CDSCTF_TEST_NATS_URL.
    #[tokio::test]
    async fn game_consumers_fan_out_and_resume_across_instances() {
        let Ok(url) = std::env::var("CDSCTF_TEST_NATS_URL") else {
            return;
        };
        async fn open(url: &str) -> GameEvents {
            let client = async_nats::connect(url).await.unwrap();
            Queue {
                jet_stream: jetstream::new(client.clone()),
                client,
            }
            .game_events()
            .await
            .unwrap()
        }
        let a = open(&url).await;
        let b = open(&url).await;
        let game_id = 100_001 + i64::from(std::process::id());
        a.publish(game_id, "history").await.unwrap();
        let mut bot = a.subscribe(game_id, None).await.unwrap();
        let mut screen = b.subscribe(game_id, None).await.unwrap();
        a.publish(game_id + 1, "another game").await.unwrap();
        b.publish(game_id, "first").await.unwrap();
        let cursor = receive(&mut bot, "first").await;
        assert_eq!(receive(&mut screen, "first").await, cursor);
        drop(bot);

        a.publish(game_id + 1, "another game").await.unwrap();
        a.publish(game_id, "missed").await.unwrap();
        let (first, last) = b.retained_sequences().await.unwrap();
        assert!(first <= cursor && cursor + 1 < last);
        let mut resumed = b.subscribe(game_id, Some(cursor + 1)).await.unwrap();
        assert_eq!(
            receive(&mut resumed, "missed").await,
            receive(&mut screen, "missed").await
        );
        a.publish(game_id, "live").await.unwrap();
        assert_eq!(
            receive(&mut resumed, "live").await,
            receive(&mut screen, "live").await
        );
    }
}
