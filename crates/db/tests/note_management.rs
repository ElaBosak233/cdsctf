use cds_db::{
    DbError,
    note::{self, FindNotesOptions},
    sea_orm::{ConnectionTrait, Database, TransactionTrait},
};

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to PostgreSQL"]
async fn note_management_preserves_authors_content_and_filters_before_pagination() {
    let database = Database::connect(std::env::var("CDS_TEST_DATABASE_URL").unwrap())
        .await
        .unwrap();
    let tx = database.begin().await.unwrap();
    tx.execute_unprepared(
        r#"
        SET LOCAL search_path TO pg_temp;
        CREATE TEMP TABLE users ON COMMIT DROP AS
        SELECT id::bigint, name, username, NULL::text AS description, false AS banned,
               ARRAY[]::text[] AS permissions, ''::text AS hashed_password,
               NULL::text AS avatar_hash, NULL::timestamptz AS deleted_at,
               now() AS created_at, now() AS updated_at
        FROM (VALUES (1, 'Alice', 'reader'), (2, 'Bob', 'writer')) AS u(id, name, username);

        CREATE TEMP TABLE challenges ON COMMIT DROP AS
        SELECT id::bigint, title, 1 AS category, true AS public, NULL::timestamptz AS deleted_at,
               ''::text AS description, ARRAY[]::text[] AS tags, false AS has_instance,
               false AS has_attachment, false AS has_writeup, NULL::jsonb AS instance,
               NULL::text AS checker, NULL::text AS writeup, NULL::bigint AS created_by,
               NULL::bigint AS updated_by, now() AS created_at, now() AS updated_at
        FROM (VALUES (1, 'Warmup'), (2, 'Final')) AS c(id, title);

        CREATE TEMP TABLE notes ON COMMIT DROP AS
        SELECT id::bigint, content, public, user_id::bigint, challenge_id::bigint,
               now() - interval '2 days' AS created_at,
               now() - age_hours * interval '1 hour' AS updated_at
        FROM (VALUES (1, 'Draft %_1', false, 1, 1, 1),
                     (2, 'Draft ABC', true, 1, 2, 2),
                     (3, 'Other', true, 2, 1, 1))
            AS n(id, content, public, user_id, challenge_id, age_hours);
        "#,
    )
    .await
    .unwrap();
    let options = FindNotesOptions {
        sorts: Some("-updated_at,-id".into()),
        page: Some(1),
        size: Some(10),
        ..Default::default()
    };
    for (keyword, public, ids) in [
        (None, None, vec![3, 1, 2]),
        (None, Some(true), vec![3, 2]),
        (Some("alice"), Some(false), vec![1]),
        (Some("WRITER"), None, vec![3]),
        (Some("warmup"), None, vec![3, 1]),
        (Some("draft %_"), None, vec![1]),
    ] {
        let (notes, total) = note::find(
            &tx,
            FindNotesOptions {
                keyword: keyword.map(str::to_owned),
                public,
                ..options.clone()
            },
        )
        .await
        .unwrap();
        assert_eq!(total, ids.len() as u64);
        assert_eq!(notes.iter().map(|n| n.id).collect::<Vec<_>>(), ids);
    }
    let (page, total) = note::find(
        &tx,
        FindNotesOptions {
            keyword: Some("Alice".to_owned()),
            page: Some(2),
            size: Some(1),
            ..options
        },
    )
    .await
    .unwrap();
    assert_eq!(total, 2);
    assert_eq!(page[0].id, 2);

    let initial = page[0].updated_at;
    for (author, challenge, id) in [(2, 2, 2), (1, 1, 2), (1, 2, 5)] {
        assert!(matches!(
            note::update_if_current(&tx, author, challenge, id, initial, "wrong".into(), true).await,
            Err(DbError::Conflict(code)) if code == "note_conflict"
        ));
    }
    let edited = note::update_if_current(&tx, 1, 2, 2, initial, "edited".into(), true)
        .await
        .unwrap();
    assert!(edited.updated_at > initial);
    assert_eq!(edited.content, "edited");
    // The moderator still has the version from before the author edited it.
    assert!(matches!(
        note::make_private(&tx, 2, initial).await,
        Err(DbError::Conflict(code)) if code == "note_conflict"
    ));
    assert!(matches!(
        note::delete(&tx, 2, initial).await,
        Err(DbError::Conflict(code)) if code == "note_conflict"
    ));
    note::make_private(&tx, 2, edited.updated_at).await.unwrap();
    // A stale save must not republish the note.
    assert!(matches!(
        note::update_if_current(&tx, 1, 2, 2, edited.updated_at, "stale".into(), true).await,
        Err(DbError::Conflict(code)) if code == "note_conflict"
    ));
    let private = note::find_by_id(&tx, 2).await.unwrap().unwrap();
    assert!(!private.public);
    assert_eq!(private.content, edited.content);
    assert_eq!(private.user_id, page[0].user_id);
    assert!(private.updated_at > edited.updated_at);
    assert!(matches!(
        note::make_private(&tx, 2, private.updated_at).await,
        Err(DbError::Conflict(_))
    ));
    note::delete(&tx, 2, private.updated_at).await.unwrap();
    assert!(matches!(
        note::update_if_current(&tx, 1, 2, 2, private.updated_at, "stale".into(), true).await,
        Err(DbError::Conflict(code)) if code == "note_conflict"
    ));
    assert!(note::find_by_id(&tx, 2).await.unwrap().is_none());
    assert!(matches!(
        note::delete(&tx, 2, private.updated_at).await,
        Err(DbError::NotFound(code)) if code == "note_not_found"
    ));
    assert!(matches!(
        note::make_private(&tx, 2, private.updated_at).await,
        Err(DbError::NotFound(code)) if code == "note_not_found"
    ));
    assert!(note::find_by_id(&tx, 3).await.unwrap().unwrap().public);
    tx.rollback().await.unwrap();
}
