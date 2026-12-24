//! Shared traits and error types for the `queue` crate.

use thiserror::Error;

#[derive(Debug, Error)]
pub enum QueueError {
    #[error("connect error: {0}")]
    ConnectError(#[from] async_nats::ConnectError),
    #[error("drain error: {0}")]
    DrainError(#[from] async_nats::client::DrainError),
    #[error("serialization error: {0}")]
    SerializationError(#[from] serde_json::Error),
    #[error("publish error: {0}")]
    PublishError(#[from] async_nats::jetstream::context::PublishError),
    #[error("core publish error: {0}")]
    CorePublishError(#[from] async_nats::PublishError),
    #[error("subscribe error: {0}")]
    SubscribeError(#[from] async_nats::SubscribeError),
    #[error("consumer error: {0}")]
    ConsumerError(#[from] async_nats::jetstream::stream::ConsumerError),
    #[error("create stream error: {0}")]
    CreateStreamError(#[from] async_nats::jetstream::context::CreateStreamError),
    #[error("stream info error: {0}")]
    StreamInfoError(#[from] async_nats::jetstream::stream::InfoError),
    #[error("stream error: {0}")]
    StreamError(#[from] async_nats::jetstream::consumer::StreamError),
    #[error("other error: {0}")]
    OtherError(#[from] anyhow::Error),
}
