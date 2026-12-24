//! Database schema migrations (SeaORM) plus a safety net for empty
//! configuration.
//!
//! [`run`] applies pending migrations when needed, then inserts default config
//! if the table is empty.

/// Defines the `migrations` submodule (see sibling `*.rs` files).
mod migrations;

use async_trait::async_trait;
use cds_db::DbError;
use sea_orm_migration::prelude::*;
use tracing::info;

/// SeaORM migrator listing all versioned migration modules in order.
pub struct Migrator;

#[async_trait]
impl MigratorTrait for Migrator {
    /// Returns every boxed migration in chronological order.
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        vec![
            Box::new(migrations::m20261011_000001_create_config::Migration),
            Box::new(migrations::m20261011_000002_create_user::Migration),
            Box::new(migrations::m20261011_000003_create_email::Migration),
            Box::new(migrations::m20261011_000004_create_game::Migration),
            Box::new(migrations::m20261011_000005_create_challenge::Migration),
            Box::new(migrations::m20261011_000006_create_team::Migration),
            Box::new(migrations::m20261011_000007_create_game_notice::Migration),
            Box::new(migrations::m20261011_000008_create_game_challenge::Migration),
            Box::new(migrations::m20261011_000009_create_team_user::Migration),
            Box::new(migrations::m20261011_000010_create_submission::Migration),
            Box::new(migrations::m20261011_000011_create_note::Migration),
            Box::new(migrations::m20261011_000012_create_idp::Migration),
            Box::new(migrations::m20261011_000013_create_user_idp::Migration),
            Box::new(migrations::m20261011_000014_create_personal_access_token::Migration),
            Box::new(migrations::m20261028_000001_submission_failed::Migration),
            Box::new(migrations::m20261119_000001_submission_cheat_index::Migration),
            Box::new(migrations::m20261125_000001_cqrs_scoring_and_queue::Migration),
            Box::new(migrations::m20261125_000002_game_notice_refactor::Migration),
            Box::new(migrations::m20261125_000003_challenge_authors::Migration),
            Box::new(migrations::m20261215_000001_registration_policy::Migration),
            Box::new(migrations::m20261218_000001_cluster_permission::Migration),
            Box::new(migrations::m20261220_000001_create_bulletin::Migration),
            Box::new(migrations::m20261220_000002_bulletin_note_permissions::Migration),
            Box::new(migrations::m20261223_000001_game_event_token::Migration),
        ]
    }
}

/// Applies migrations and ensures a default [`cds_db::config::Config`] row
/// exists.
pub async fn run(db: &cds_db::DB) -> Result<(), DbError> {
    if !Migrator::get_pending_migrations(&db.conn).await?.is_empty() {
        info!("Migration activating");
        Migrator::up(&db.conn, None).await?;
    }

    if cds_db::config::count(&db.conn).await? < 1 {
        let _ = cds_db::config::save(&db.conn, cds_db::config::Config::default()).await?;
    }

    Ok(())
}
