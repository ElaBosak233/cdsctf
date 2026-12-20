use cds_db::{
    DbError,
    bulletin::{self, BulletinChanges, FindBulletinsOptions},
};
use cds_migrator::Migrator;
use sea_orm::{ConnectionTrait, Database, TransactionTrait};
use sea_orm_migration::{MigratorTrait, SchemaManager};

#[tokio::test]
#[ignore = "requires CDS_TEST_DATABASE_URL pointing to PostgreSQL"]
async fn publishing_order_visibility_and_revision_checks() {
    let db = Database::connect(std::env::var("CDS_TEST_DATABASE_URL").unwrap())
        .await
        .unwrap();
    let tx = db.begin().await.unwrap();
    tx.execute_unprepared(
        r#"
            SET LOCAL search_path TO pg_temp;
            CREATE TEMP TABLE users (
                id BIGINT PRIMARY KEY, name TEXT, username TEXT, avatar_hash TEXT, deleted_at TIMESTAMPTZ
            ) ON COMMIT DROP;
            INSERT INTO users VALUES (11, 'Alice', 'alice', 'alice-avatar', NULL),
                                    (12, '', 'editor', 'bob-avatar', NULL);
        "#,
    )
    .await
    .unwrap();
    let migration = Migrator::migrations()
        .into_iter()
        .find(|migration| migration.name() == "m20261220_000001_create_bulletin")
        .unwrap();
    let manager = SchemaManager::new(&tx);
    migration.up(&manager).await.unwrap();

    let public = FindBulletinsOptions {
        published: Some(true),
        page: 1,
        size: 10,
        ..Default::default()
    };
    let draft = bulletin::create(&tx, 11, " Draft ".into(), "".into(), None)
        .await
        .unwrap();
    assert_eq!(draft.title, "Draft");
    assert!(!draft.published);
    assert_eq!((draft.created_by, draft.updated_by), (Some(11), Some(11)));
    assert_eq!(draft.created_by_name.as_deref(), Some("Alice"));
    assert_eq!(draft.updated_by_name.as_deref(), Some("Alice"));
    assert_eq!(
        draft.created_by_avatar_hash.as_deref(),
        Some("alice-avatar")
    );
    assert_eq!(bulletin::find(&tx, public.clone()).await.unwrap().1, 0);
    assert!(matches!(
        bulletin::find_by_id(&tx, draft.id, true).await,
        Err(DbError::NotFound(_))
    ));
    let pin = || BulletinChanges {
        pinned: Some(true),
        ..Default::default()
    };
    assert!(matches!(
        bulletin::update(&tx, draft.id, draft.updated_at, 12, pin()).await,
        Err(DbError::BadRequest(_))
    ));
    let publish = || BulletinChanges {
        published: Some(true),
        ..Default::default()
    };
    let blank = bulletin::update(&tx, draft.id, draft.updated_at, 12, publish()).await;
    assert!(matches!(blank, Err(DbError::BadRequest(code)) if code == "bulletin_content_required"));

    let first = bulletin::update(
        &tx,
        draft.id,
        draft.updated_at,
        12,
        BulletinChanges {
            content: Some("内容".repeat(5000)),
            cover_hash: Some(Some("a".repeat(64))),
            ..publish()
        },
    )
    .await
    .unwrap();
    assert!(first.published);
    assert_eq!((first.created_by, first.updated_by), (Some(11), Some(12)));
    assert_eq!(first.updated_by_name.as_deref(), Some("editor"));
    assert_eq!(first.updated_by_avatar_hash.as_deref(), Some("bob-avatar"));

    let second = bulletin::create(&tx, 11, "ABC 100%_".into(), "body".into(), None)
        .await
        .unwrap();
    let latest = bulletin::create(&tx, 11, "ABC 1000".into(), "last".into(), None)
        .await
        .unwrap();
    // Publish out of order to verify unpinned articles retain creation order.
    let latest = bulletin::update(&tx, latest.id, latest.updated_at, 11, publish())
        .await
        .unwrap();
    let second = bulletin::update(&tx, second.id, second.updated_at, 12, publish())
        .await
        .unwrap();
    let (rows, _) = bulletin::find(&tx, public.clone()).await.unwrap();
    assert_eq!(
        rows.iter().map(|x| x.id).collect::<Vec<_>>(),
        [latest.id, second.id, first.id]
    );
    let second = bulletin::update(&tx, second.id, second.updated_at, 11, pin())
        .await
        .unwrap();
    let first = bulletin::update(&tx, first.id, first.updated_at, 11, pin())
        .await
        .unwrap();
    let (rows, total) = bulletin::find(&tx, public.clone()).await.unwrap();
    assert_eq!(total, 3);
    assert_eq!(
        rows.iter().map(|x| x.id).collect::<Vec<_>>(),
        [first.id, second.id, latest.id]
    );
    assert_eq!(rows[0].content.chars().count(), 4096);
    assert_eq!(rows[0].updated_by, Some(11));
    assert_eq!(
        rows[0].updated_by_avatar_hash.as_deref(),
        Some("alice-avatar")
    );
    assert_eq!(
        bulletin::find_by_id(&tx, first.id, true)
            .await
            .unwrap()
            .content,
        first.content
    );
    let (page, total) = bulletin::find(
        &tx,
        FindBulletinsOptions {
            keyword: Some("abc 100%_".into()),
            size: 1,
            ..public.clone()
        },
    )
    .await
    .unwrap();
    assert_eq!(total, 1);
    assert_eq!(page[0].id, second.id);

    let edited = bulletin::update(
        &tx,
        first.id,
        first.updated_at,
        12,
        BulletinChanges {
            title: Some("Revised".into()),
            cover_hash: Some(None),
            ..publish()
        },
    )
    .await
    .unwrap();
    assert_eq!(edited.pinned_at, first.pinned_at);
    assert!(edited.published);
    assert_eq!(edited.created_at, first.created_at);
    assert_eq!(edited.updated_by, Some(12));
    assert_eq!(edited.created_by, Some(11));
    assert_eq!(edited.cover_hash, None);
    assert!(edited.updated_at > first.updated_at);
    assert!(matches!(
        bulletin::delete(&tx, first.id, first.updated_at).await,
        Err(DbError::Conflict(_))
    ));
    assert!(matches!(
        bulletin::update(&tx, first.id, first.updated_at, 11, pin()).await,
        Err(DbError::Conflict(_))
    ));

    let unpinned = bulletin::update(
        &tx,
        edited.id,
        edited.updated_at,
        12,
        BulletinChanges {
            pinned: Some(false),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    assert_eq!(unpinned.pinned_at, None);
    assert!(unpinned.published);
    assert_eq!(unpinned.created_at, first.created_at);
    let (rows, _) = bulletin::find(&tx, public.clone()).await.unwrap();
    assert_eq!(
        rows.iter().map(|x| x.id).collect::<Vec<_>>(),
        [second.id, latest.id, first.id]
    );

    let hidden = bulletin::update(
        &tx,
        second.id,
        second.updated_at,
        12,
        BulletinChanges {
            published: Some(false),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    assert!(!hidden.published);
    assert_eq!(hidden.pinned_at, None);
    assert_eq!(hidden.updated_by, Some(12));
    assert_eq!(bulletin::find(&tx, public.clone()).await.unwrap().1, 2);
    assert_eq!(
        bulletin::find(
            &tx,
            FindBulletinsOptions {
                published: Some(false),
                ..public
            }
        )
        .await
        .unwrap()
        .1,
        1
    );
    assert!(matches!(
        bulletin::find_by_id(&tx, hidden.id, true).await,
        Err(DbError::NotFound(_))
    ));
    bulletin::delete(&tx, hidden.id, hidden.updated_at)
        .await
        .unwrap();
    assert!(matches!(
        bulletin::find_by_id(&tx, hidden.id, false).await,
        Err(DbError::NotFound(_))
    ));

    tx.execute_unprepared("UPDATE users SET deleted_at=now() WHERE id=12")
        .await
        .unwrap();
    let soft_deleted = bulletin::find_by_id(&tx, first.id, true).await.unwrap();
    assert_eq!(soft_deleted.updated_by_name, None);
    assert_eq!(soft_deleted.updated_by_avatar_hash, None);
    assert_eq!(soft_deleted.created_by_name.as_deref(), Some("Alice"));
    tx.execute_unprepared("DELETE FROM users").await.unwrap();
    let deleted = bulletin::find_by_id(&tx, first.id, true).await.unwrap();
    assert_eq!((deleted.created_by, deleted.updated_by), (None, None));
    migration.down(&manager).await.unwrap();
    migration.up(&manager).await.unwrap();
    tx.rollback().await.unwrap();
}
