use cds_migrator::Migrator;
use sea_orm::{ConnectionTrait, Database, DbBackend, Statement};
use sea_orm_migration::MigratorTrait;

async fn isolated_database(prefix: &str) -> (sea_orm::DatabaseConnection, String) {
    let mut options = sea_orm::ConnectOptions::new(
        std::env::var("CDS_TEST_DATABASE_URL").expect("requires disposable PostgreSQL"),
    );
    options.max_connections(1).min_connections(1);
    let database = Database::connect(options).await.unwrap();
    // Both migrations need this database-wide extension. Install it once in
    // public, outside the per-test schemas that are removed after each test.
    static EXTENSION: tokio::sync::OnceCell<()> = tokio::sync::OnceCell::const_new();
    EXTENSION
        .get_or_init(|| async {
            database
                .execute_unprepared("CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public")
                .await
                .unwrap();
        })
        .await;
    let schema = format!("{prefix}_{}", std::process::id());
    database
        .execute_unprepared(&format!(
            "CREATE SCHEMA {schema}; SET search_path TO {schema}"
        ))
        .await
        .unwrap();
    Migrator::install(&database).await.unwrap();
    database
        .execute_unprepared(&format!("SET search_path TO {schema}, public"))
        .await
        .unwrap();
    (database, schema)
}

// These tests upgrade to the latest schema before rolling back. Resolve the
// migration by name so appending a new one doesn't change the target.
async fn rollback_through(database: &sea_orm::DatabaseConnection, name: &str) {
    let newer = Migrator::migrations()
        .iter()
        .rev()
        .position(|migration| migration.name() == name)
        .unwrap_or_else(|| panic!("missing migration {name}"));
    Migrator::down(database, Some(newer as u32 + 1))
        .await
        .unwrap();
}

async fn game_state_columns(
    database: &sea_orm::DatabaseConnection,
) -> Vec<(String, String, String)> {
    database
        .query_all_raw(Statement::from_string(
            DbBackend::Postgres,
            r#"
                SELECT column_name, column_default, is_nullable
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'games'
                  AND column_name IN ('paused', 'blacked_out')
                ORDER BY column_name
            "#,
        ))
        .await
        .unwrap()
        .into_iter()
        .map(|row| {
            (
                row.try_get("", "column_name").unwrap(),
                row.try_get("", "column_default").unwrap(),
                row.try_get("", "is_nullable").unwrap(),
            )
        })
        .collect()
}

async fn idp_state_columns(
    database: &sea_orm::DatabaseConnection,
) -> Vec<(String, String, String, String, Option<String>)> {
    database
        .query_all_raw(Statement::from_string(
            DbBackend::Postgres,
            r#"
                SELECT table_name, column_name, data_type, is_nullable, column_default
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND (table_name, column_name) IN (
                    ('idps', 'registration_enabled'),
                    ('user_idps', 'source')
                  )
                ORDER BY table_name, column_name
            "#,
        ))
        .await
        .unwrap()
        .into_iter()
        .map(|row| {
            (
                row.try_get("", "table_name").unwrap(),
                row.try_get("", "column_name").unwrap(),
                row.try_get("", "data_type").unwrap(),
                row.try_get("", "is_nullable").unwrap(),
                row.try_get("", "column_default").unwrap(),
            )
        })
        .collect()
}

async fn timestamp_column_types(database: &sea_orm::DatabaseConnection) -> Vec<(String, String)> {
    database
        .query_all_raw(Statement::from_string(
            DbBackend::Postgres,
            r#"
                SELECT table_name, column_name
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND data_type = 'timestamp with time zone'
                  AND (table_name, column_name) IN (
                    ('users', 'deleted_at'), ('users', 'created_at'), ('users', 'updated_at'),
                    ('games', 'started_at'), ('games', 'frozen_at'), ('games', 'ended_at'), ('games', 'created_at'),
                    ('challenges', 'deleted_at'), ('challenges', 'created_at'), ('challenges', 'updated_at'),
                    ('game_notices', 'created_at'), ('game_notices', 'updated_at'), ('game_challenges', 'frozen_at'),
                    ('submissions', 'created_at'), ('submissions', 'processing_at'), ('submissions', 'checked_at'),
                    ('notes', 'created_at'), ('notes', 'updated_at'),
                    ('idps', 'created_at'), ('idps', 'updated_at'),
                    ('user_idps', 'created_at'), ('user_idps', 'updated_at')
                  )
                ORDER BY table_name, column_name
            "#,
        ))
        .await
        .unwrap()
        .into_iter()
        .map(|row| {
            (
                row.try_get("", "table_name").unwrap(),
                row.try_get("", "column_name").unwrap(),
            )
        })
        .collect()
}

async fn user_idp_check_constraint_count(database: &sea_orm::DatabaseConnection) -> i64 {
    database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            r#"
                SELECT COUNT(*) AS count
                FROM pg_constraint
                WHERE conrelid = 'user_idps'::regclass
                  AND contype = 'c'
            "#,
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap()
}

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to disposable PostgreSQL"]
async fn initial_state_columns_are_created_on_postgres() {
    let (database, schema) = isolated_database("initial_states").await;
    Migrator::up(&database, None).await.unwrap();
    assert_eq!(timestamp_column_types(&database).await.len(), 22);
    let columns = game_state_columns(&database).await;
    assert_eq!(columns.len(), 2);
    assert!(columns.iter().all(|(_, default, nullable)| {
        default.eq_ignore_ascii_case("false") && nullable == "NO"
    }));

    let idp_columns = idp_state_columns(&database).await;
    assert_eq!(
        idp_columns,
        vec![
            (
                "idps".to_string(),
                "registration_enabled".to_string(),
                "boolean".to_string(),
                "NO".to_string(),
                Some("false".to_string()),
            ),
            (
                "user_idps".to_string(),
                "source".to_string(),
                "character varying".to_string(),
                "NO".to_string(),
                None,
            ),
        ]
    );
    assert_eq!(user_idp_check_constraint_count(&database).await, 0);
    database
        .execute_unprepared(&format!(
            "SET search_path TO public; DROP SCHEMA {schema} CASCADE"
        ))
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to disposable PostgreSQL"]
async fn submission_failure_constraint_supports_upgrade_and_rollback() {
    let (database, schema) = isolated_database("submission_failure").await;
    Migrator::up(&database, None).await.unwrap();
    let definition = |database: sea_orm::DatabaseConnection| async move {
        database.query_one_raw(Statement::from_string(DbBackend::Postgres,
            "SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = 'submissions'::regclass AND conname = 'chk_submissions_status'"
        )).await.unwrap().unwrap().try_get::<String>("", "definition").unwrap()
    };
    assert!(definition(database.clone()).await.contains("failed"));
    rollback_through(&database, "m20261028_000001_submission_failed").await;
    assert!(!definition(database.clone()).await.contains("failed"));
    Migrator::up(&database, None).await.unwrap();
    assert!(definition(database.clone()).await.contains("failed"));
    database
        .execute_unprepared(&format!(
            "SET search_path TO public; DROP SCHEMA {schema} CASCADE"
        ))
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to disposable PostgreSQL"]
async fn cqrs_scoring_and_queue_migration_upgrades_and_rolls_back() {
    let (database, schema) = isolated_database("cqrs_scoring_queue").await;
    Migrator::up(&database, None).await.unwrap();

    // Derived score columns and games.score_revision must be removed.
    let remaining: i64 = database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            r#"
                SELECT COUNT(*) AS count
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND (
                    (table_name = 'games' AND column_name = 'score_revision')
                    OR (table_name = 'game_challenges' AND column_name = 'pts')
                    OR (table_name = 'teams' AND column_name IN ('pts', 'rank'))
                    OR (table_name = 'submissions' AND column_name IN ('pts', 'rank'))
                  )
            "#,
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap();
    assert_eq!(remaining, 0);

    // New indexes must exist.
    let indexes: i64 = database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            r#"
                SELECT COUNT(*) AS count
                FROM pg_indexes
                WHERE schemaname = current_schema()
                  AND indexname IN (
                    'idx_submissions_work_queue',
                    'uq_submissions_correct_game',
                    'uq_submissions_correct_standalone',
                    'idx_submissions_scoring',
                    'idx_teams_game_state'
                  )
            "#,
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap();
    assert_eq!(indexes, 5);

    // Rollback restores legacy columns and drops new indexes cleanly.
    rollback_through(&database, "m20261125_000001_cqrs_scoring_and_queue").await;
    let restored: i64 = database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            r#"
                SELECT COUNT(*) AS count
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND (
                    (table_name = 'games' AND column_name = 'score_revision')
                    OR (table_name = 'game_challenges' AND column_name = 'pts')
                    OR (table_name = 'teams' AND column_name IN ('pts', 'rank'))
                    OR (table_name = 'submissions' AND column_name IN ('pts', 'rank'))
                  )
            "#,
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap();
    assert_eq!(restored, 6);

    Migrator::up(&database, None).await.unwrap();
    database
        .execute_unprepared(&format!(
            "SET search_path TO public; DROP SCHEMA {schema} CASCADE"
        ))
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to disposable PostgreSQL"]
async fn game_notice_refactor_migration_upgrades_cascades_and_rolls_back() {
    let (database, schema) = isolated_database("game_notice_refactor").await;
    Migrator::up(&database, None).await.unwrap();

    // Seed one user, one game, one challenge, one game_challenge, and two
    // notices (one general, one bound to the game_challenge).
    database
        .execute_unprepared(
            r#"
                INSERT INTO users (id, name, username, banned, permissions, hashed_password, created_at, updated_at)
                VALUES (1, 'Admin', 'admin', FALSE, ARRAY[]::TEXT[], 'hash', NOW(), NOW());

                INSERT INTO games (id, title, enabled, public, paused, blacked_out, writeup_required, member_limit_min, member_limit_max, timeslots, started_at, frozen_at, ended_at, created_at)
                VALUES (1, 'Test Game', TRUE, TRUE, FALSE, FALSE, FALSE, 1, 3, '[]'::JSONB, NOW(), NOW(), NOW(), NOW());

                INSERT INTO challenges (id, title, description, category, tags, has_instance, has_attachment, has_writeup, public, created_at, updated_at)
                VALUES (10, 'Web 1', 'desc', 1, ARRAY[]::TEXT[], FALSE, FALSE, FALSE, FALSE, NOW(), NOW());

                INSERT INTO game_challenges (game_id, challenge_id, difficulty, max_pts, min_pts, bonus_ratios, enabled)
                VALUES (1, 10, 5, 1000, 100, ARRAY[10, 5]::BIGINT[], TRUE);

                INSERT INTO game_notices (game_id, challenge_id, title, content, created_by, updated_by, created_at, updated_at)
                VALUES
                    (1, NULL, 'General', 'general body', 1, 1, NOW(), NOW()),
                    (1, 10, 'Challenge Hint', 'hint body', 1, 1, NOW(), NOW());
            "#,
        )
        .await
        .unwrap();

    // Removing the challenge from the game cascades to its bound notice only.
    database
        .execute_unprepared("DELETE FROM game_challenges WHERE game_id = 1 AND challenge_id = 10")
        .await
        .unwrap();

    let remaining_notices: i64 = database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            "SELECT COUNT(*) AS count FROM game_notices WHERE game_id = 1",
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap();
    assert_eq!(remaining_notices, 1);

    // Deleting the admin user sets created_by / updated_by to NULL cleanly.
    database
        .execute_unprepared("DELETE FROM users WHERE id = 1")
        .await
        .unwrap();
    let null_authors: i64 = database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            "SELECT COUNT(*) AS count FROM game_notices WHERE game_id = 1 AND created_by IS NULL AND updated_by IS NULL",
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap();
    assert_eq!(null_authors, 1);

    // Rollback drops the new columns and re-upgrade restores them cleanly.
    rollback_through(&database, "m20261125_000002_game_notice_refactor").await;
    let remaining_cols: i64 = database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            r#"
                SELECT COUNT(*) AS count
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'game_notices'
                  AND column_name IN ('challenge_id', 'created_by', 'updated_by', 'updated_at')
            "#,
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap();
    assert_eq!(remaining_cols, 0);

    Migrator::up(&database, None).await.unwrap();
    database
        .execute_unprepared(&format!(
            "SET search_path TO public; DROP SCHEMA {schema} CASCADE"
        ))
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to disposable PostgreSQL"]
async fn challenge_authors_migration_backfills_first_manager_and_rolls_back() {
    let (database, schema) = isolated_database("challenge_authors").await;
    // Apply everything BEFORE m20261125_000003_challenge_authors so we can seed
    // legacy challenges and verify the backfill picks the lowest-ID non-deleted
    // user with `management:challenge`.
    Migrator::up(&database, None).await.unwrap();
    rollback_through(&database, "m20261125_000003_challenge_authors").await;

    database
        .execute_unprepared(
            r#"
                INSERT INTO users (id, name, username, banned, permissions, hashed_password, deleted_at, created_at, updated_at)
                VALUES
                    (1, 'Regular', 'regular', FALSE, ARRAY['basic']::TEXT[], 'hash', NULL, NOW(), NOW()),
                    (2, 'DeletedAdmin', 'deladmin', FALSE, ARRAY['management:challenge']::TEXT[], 'hash', NOW(), NOW(), NOW()),
                    (3, 'FirstManager', 'manager1', FALSE, ARRAY['basic', 'management:challenge']::TEXT[], 'hash', NULL, NOW(), NOW()),
                    (4, 'SecondManager', 'manager2', FALSE, ARRAY['management:challenge']::TEXT[], 'hash', NULL, NOW(), NOW());

                INSERT INTO challenges (id, title, description, category, tags, has_instance, has_attachment, has_writeup, public, created_at, updated_at)
                VALUES
                    (10, 'Legacy 1', 'desc', 1, ARRAY[]::TEXT[], FALSE, FALSE, FALSE, FALSE, NOW(), NOW()),
                    (11, 'Legacy 2', 'desc', 2, ARRAY[]::TEXT[], FALSE, FALSE, FALSE, FALSE, NOW(), NOW());
            "#,
        )
        .await
        .unwrap();

    // Run m20261125_000003_challenge_authors.
    Migrator::up(&database, None).await.unwrap();

    let backfilled: i64 = database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            "SELECT COUNT(*) AS count FROM challenges WHERE created_by = 3 AND updated_by = 3",
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap();
    assert_eq!(backfilled, 2);

    // Deleting user 3 sets created_by / updated_by to NULL via ON DELETE SET
    // NULL.
    database
        .execute_unprepared("DELETE FROM users WHERE id = 3")
        .await
        .unwrap();
    let nulled: i64 = database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            "SELECT COUNT(*) AS count FROM challenges WHERE created_by IS NULL AND updated_by IS NULL",
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap();
    assert_eq!(nulled, 2);

    // Rollback drops columns cleanly.
    rollback_through(&database, "m20261125_000003_challenge_authors").await;
    let remaining_cols: i64 = database
        .query_one_raw(Statement::from_string(
            DbBackend::Postgres,
            r#"
                SELECT COUNT(*) AS count
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'challenges'
                  AND column_name IN ('created_by', 'updated_by')
            "#,
        ))
        .await
        .unwrap()
        .unwrap()
        .try_get("", "count")
        .unwrap();
    assert_eq!(remaining_cols, 0);

    Migrator::up(&database, None).await.unwrap();
    database
        .execute_unprepared(&format!(
            "SET search_path TO public; DROP SCHEMA {schema} CASCADE"
        ))
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to disposable PostgreSQL"]
async fn registration_upgrade_preserves_access_without_promoting_idp_managers() {
    let (database, schema) = isolated_database("registration").await;
    Migrator::up(&database, None).await.unwrap();
    rollback_through(&database, "m20261215_000001_registration_policy").await;
    database.execute_unprepared(
        r#"
        INSERT INTO configs (data) VALUES ('{"auth":{"registration_enabled":false},"email":{"enabled":true}}');
        INSERT INTO idps (name, registration_enabled, script, created_at, updated_at) VALUES
            ('open', true, '', now(), now()), ('closed', false, '', now(), now());
        INSERT INTO users (name, username, permissions, hashed_password, created_at, updated_at) VALUES
            ('pending', 'pending', ARRAY['management:idp'], '', now(), now()),
            ('verified', 'verified', ARRAY['management:config','management:idp'], '', now(), now()),
            ('basic', 'basic', ARRAY['basic'], '', now(), now());
        "#,
    ).await.unwrap();
    Migrator::up(&database, None).await.unwrap();
    let check = |query: &str| {
        let statement =
            Statement::from_string(DbBackend::Postgres, format!("SELECT ({query}) AS ok"));
        let conn = &database;
        async move {
            assert!(
                conn.query_one_raw(statement)
                    .await
                    .unwrap()
                    .unwrap()
                    .try_get::<bool>("", "ok")
                    .unwrap()
            );
        }
    };
    check(r#"SELECT data->'auth' = '{"local_registration_enabled":false,"basic_grant_policy":"email_verification"}' FROM configs"#).await;
    check("SELECT array_agg(registration_enabled ORDER BY id) = ARRAY[true,false] FROM idps").await;
    check("SELECT permissions = ARRAY[]::text[] FROM users WHERE username='pending'").await;
    check("SELECT permissions = ARRAY['management:config'] FROM users WHERE username='verified'")
        .await;
    check("SELECT permissions = ARRAY['basic'] FROM users WHERE username='basic'").await;

    rollback_through(&database, "m20261215_000001_registration_policy").await;
    check("SELECT data->'auth' = '{\"local_registration_enabled\":false}' FROM configs").await;
    check("SELECT array_agg(registration_enabled ORDER BY id) = ARRAY[true,false] FROM idps").await;
    database.execute_unprepared(
        r#"UPDATE configs SET data = '{"auth":{"local_registration_enabled":true},"email":{"enabled":false}}'"#,
    ).await.unwrap();
    Migrator::up(&database, None).await.unwrap();
    check("SELECT data #>> '{auth,basic_grant_policy}' = 'manual' FROM configs").await;
    check("SELECT registration_enabled FROM idps WHERE name='open'").await;

    database
        .execute_unprepared(&format!(
            "SET search_path TO public; DROP SCHEMA {schema} CASCADE"
        ))
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to disposable PostgreSQL"]
async fn cluster_permission_upgrade_only_grants_full_administrators_once() {
    check_permission_upgrade(
        "m20261218_000001_cluster_permission",
        &[
            "management:user",
            "management:config",
            "management:game",
            "management:challenge",
        ],
        &["management:cluster"],
    )
    .await;
}

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to disposable PostgreSQL"]
async fn bulletin_note_permissions_only_grant_full_administrators_missing_permissions() {
    check_permission_upgrade(
        "m20261220_000002_bulletin_note_permissions",
        &[
            "management:user",
            "management:config",
            "management:game",
            "management:challenge",
            "management:cluster",
        ],
        &["management:bulletin", "management:note"],
    )
    .await;
}

async fn check_permission_upgrade(migration: &str, legacy: &[&str], grants: &[&str]) {
    let (database, schema) = isolated_database(migration).await;
    Migrator::up(&database, None).await.unwrap();
    rollback_through(&database, migration).await;

    let mut cases = vec![
        (vec![], false),
        (vec!["basic"], false),
        (legacy.to_vec(), true),
        ([&["basic"][..], legacy].concat(), true),
        ([grants, legacy].concat(), false),
    ];
    for &grant in grants {
        cases.push((vec![grant], false));
        cases.push(([&[grant][..], legacy].concat(), true));
    }
    for &missing in legacy {
        let mut partial = legacy.to_vec();
        partial.retain(|permission| *permission != missing);
        partial.push("basic");
        cases.push((partial, false));
    }
    for (index, (permissions, _)) in cases.iter().enumerate() {
        let values = permissions
            .iter()
            .map(|value| value.to_string())
            .collect::<Vec<_>>();
        database.execute_raw(Statement::from_sql_and_values(
            DbBackend::Postgres,
            "INSERT INTO users (name, username, permissions, hashed_password, created_at, updated_at)
             VALUES ($1, $1, $2, '', now(), now())",
            [format!("user{index}").into(), values.into()],
        )).await.unwrap();
    }

    // Later migrations may grant additional permissions.
    Migrator::up(&database, Some(1)).await.unwrap();
    for rollback in [false, true] {
        if rollback {
            Migrator::down(&database, Some(1)).await.unwrap();
        }
        let users = database
            .query_all_raw(Statement::from_string(
                DbBackend::Postgres,
                "SELECT permissions FROM users ORDER BY id",
            ))
            .await
            .unwrap();
        assert_eq!(users.len(), cases.len());
        for (row, (before, eligible)) in users.iter().zip(&cases) {
            let mut expected = before.clone();
            if rollback {
                expected.retain(|permission| !grants.contains(permission));
            } else if *eligible {
                for grant in grants {
                    if !expected.contains(grant) {
                        expected.push(grant);
                    }
                }
            }
            assert_eq!(
                row.try_get::<Vec<String>>("", "permissions").unwrap(),
                expected
            );
        }
    }

    database
        .execute_unprepared(&format!(
            "SET search_path TO public; DROP SCHEMA {schema} CASCADE"
        ))
        .await
        .unwrap();
}
