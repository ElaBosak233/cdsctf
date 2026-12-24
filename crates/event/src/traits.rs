//! Errors surfaced by the game event stream and its connection registry.

use thiserror::Error;

#[derive(Error, Debug)]
pub enum EventError {
    #[error("invalid event cursor")]
    InvalidCursor,
    #[error("event cursor expired")]
    ExpiredCursor,
    #[error("game connection limit reached")]
    ConnectionLimit,
    #[error("game connection lease expired")]
    LeaseExpired,
    #[error("queue error: {0}")]
    QueueError(#[from] cds_queue::traits::QueueError),
    #[error("Valkey error: {0}")]
    Valkey(#[from] cds_cache::redis::RedisError),
    #[error("connection serialization error: {0}")]
    Serialization(#[from] serde_json::Error),
    #[error("other error: {0}")]
    OtherError(#[from] anyhow::Error),
}
