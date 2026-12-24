//! Background workers:
//!
//! | Module      | Mechanism                                      | Purpose                    |
//! |-------------|------------------------------------------------|----------------------------|
//! | [`checker`] | PG `FOR UPDATE SKIP LOCKED` + NATS Core wakeup | Asynchronous flag judging  |
//! | `events` | Game clock and Valkey score epochs | Match transitions and blood changes |
//! | [`mailbox`] | JetStream `cds.mail.send`                      | Outbound SMTP delivery     |
//!
//! Dynamic scoring is no longer a background mutating worker — it is served
//! directly as a CQRS read model by [`cds_score::Score`].

use cds_cache::Cache;
use cds_checker::Checker;
use cds_db::DB;
use cds_event::EventManager;
use cds_mailbox::Mailbox;
use cds_queue::Queue;
use cds_score::Score;

/// Pull-on-capacity submission checker worker backed by PostgreSQL.
pub mod checker;

mod events;

/// JetStream consumer for outbound SMTP mail (`cds.mail.send`).
pub mod mailbox;

/// Starts all background worker tasks.
#[tracing::instrument(skip_all, fields(handler = "init"))]
pub async fn init(
    db: &DB,
    queue: &Queue,
    checker: &Checker,
    score: &Score,
    mailbox: &Mailbox,
    event: &EventManager,
    cache: &Cache,
) -> Result<(), anyhow::Error> {
    let cache = cache.scoped("event");
    crate::events::spawn(db, score, event, &cache);
    crate::checker::spawn(db, queue, checker, score, event, &cache).await;
    crate::mailbox::spawn(queue, mailbox).await;
    Ok(())
}
