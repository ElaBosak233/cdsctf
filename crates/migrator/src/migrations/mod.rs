//! SeaORM migration `mod` — applies forward/backward schema changes.

/// Defines the `m20261011_000001_create_config` submodule (see sibling `*.rs`
/// files).
pub mod m20261011_000001_create_config;

/// Defines the `m20261011_000002_create_user` submodule (see sibling `*.rs`
/// files).
pub mod m20261011_000002_create_user;

/// Defines the `m20261011_000003_create_email` submodule (see sibling `*.rs`
/// files).
pub mod m20261011_000003_create_email;

/// Defines the `m20261011_000004_create_game` submodule (see sibling `*.rs`
/// files).
pub mod m20261011_000004_create_game;

/// Defines the `m20261011_000005_create_challenge` submodule (see sibling
/// `*.rs` files).
pub mod m20261011_000005_create_challenge;

/// Defines the `m20261011_000006_create_team` submodule (see sibling `*.rs`
/// files).
pub mod m20261011_000006_create_team;

/// Defines the `m20261011_000007_create_game_notice` submodule (see sibling
/// `*.rs` files).
pub mod m20261011_000007_create_game_notice;

/// Defines the `m20261011_000008_create_game_challenge` submodule (see sibling
/// `*.rs` files).
pub mod m20261011_000008_create_game_challenge;

/// Defines the `m20261011_000009_create_team_user` submodule (see sibling
/// `*.rs` files).
pub mod m20261011_000009_create_team_user;

/// Defines the `m20261011_000010_create_submission` submodule (see sibling
/// `*.rs` files).
pub mod m20261011_000010_create_submission;

/// Defines the `m20261011_000011_create_note` submodule (see sibling `*.rs`
/// files).
pub mod m20261011_000011_create_note;

/// Defines the `m20261011_000012_create_idp` submodule (see sibling `*.rs`
/// files).
pub mod m20261011_000012_create_idp;

/// Defines the `m20261011_000013_create_user_idp` submodule (see sibling `*.rs`
/// files).
pub mod m20261011_000013_create_user_idp;

/// Defines the personal access token migration.
pub mod m20261011_000014_create_personal_access_token;

pub mod m20261028_000001_submission_failed;

pub mod m20261119_000001_submission_cheat_index;

pub mod m20261125_000001_cqrs_scoring_and_queue;

pub mod m20261125_000002_game_notice_refactor;

pub mod m20261125_000003_challenge_authors;

pub mod m20261215_000001_registration_policy;

pub mod m20261218_000001_cluster_permission;

pub mod m20261220_000001_create_bulletin;

pub mod m20261220_000002_bulletin_note_permissions;

pub mod m20261223_000001_game_event_token;
