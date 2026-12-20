//! Storage for site-wide announcements.

use sea_orm::{
    ActiveModelTrait, ColumnTrait, ConnectionTrait, DatabaseTransaction, EntityTrait,
    IntoActiveModel, JoinType, Order, PaginatorTrait, QueryFilter, QueryOrder, QuerySelect, Select,
    Set, TransactionTrait,
    sea_query::{Expr, IntoCondition, NullOrdering, extension::postgres::PgExpr},
};
use time::OffsetDateTime;

use crate::{
    BulletinView, DbError,
    entity::{
        bulletin::{ActiveModel, Column, Entity, Model},
        user,
    },
};

#[derive(Clone, Debug, Default)]
pub struct FindBulletinsOptions {
    pub id: Option<i64>,
    pub keyword: Option<String>,
    pub published: Option<bool>,
    pub page: u32,
    pub size: u64,
}

fn projection() -> Select<Entity> {
    use sea_orm::ExprTrait;

    let author = |column: Column| {
        Entity::belongs_to(user::Entity)
            .from(column)
            .to(user::Column::Id)
            .on_condition(|_, alias| {
                Expr::col((alias, user::Column::DeletedAt))
                    .is_null()
                    .into_condition()
            })
            .into()
    };
    Entity::find()
        .join_as(JoinType::LeftJoin, author(Column::CreatedBy), "creator")
        .join_as(JoinType::LeftJoin, author(Column::UpdatedBy), "editor")
        .select_only()
        .columns([
            Column::Id,
            Column::Title,
            Column::CoverHash,
            Column::CreatedBy,
            Column::UpdatedBy,
            Column::Published,
            Column::PinnedAt,
            Column::CreatedAt,
            Column::UpdatedAt,
        ])
        .column_as(
            Expr::cust("COALESCE(NULLIF(creator.name, ''), creator.username)"),
            "created_by_name",
        )
        .column_as(
            Expr::col(("creator", user::Column::AvatarHash)),
            "created_by_avatar_hash",
        )
        .column_as(
            Expr::cust("COALESCE(NULLIF(editor.name, ''), editor.username)"),
            "updated_by_name",
        )
        .column_as(
            Expr::col(("editor", user::Column::AvatarHash)),
            "updated_by_avatar_hash",
        )
}

pub async fn find(
    conn: &impl ConnectionTrait,
    options: FindBulletinsOptions,
) -> Result<(Vec<BulletinView>, u64), DbError> {
    // Bound article data read for summaries even when posts are very long.
    let mut query = projection().column_as(Expr::cust("LEFT(bulletins.content, 4096)"), "content");
    if let Some(published) = options.published {
        query = query.filter(Column::Published.eq(published));
    }
    if let Some(id) = options.id {
        query = query.filter(Column::Id.eq(id));
    }
    if let Some(keyword) = options.keyword {
        query = query.filter(
            Expr::col((Entity, Column::Title)).ilike(super::literal_search_pattern(&keyword)),
        );
    }

    let pages = query
        .order_by_with_nulls(Column::PinnedAt, Order::Desc, NullOrdering::Last)
        .order_by_desc(Column::CreatedAt)
        .order_by_desc(Column::Id)
        .into_model::<BulletinView>()
        .paginate(conn, options.size.clamp(1, 100));
    let total = pages.num_items().await?;
    let records = pages
        .fetch_page(u64::from(options.page.saturating_sub(1)))
        .await?;
    Ok((records, total))
}

pub async fn find_by_id(
    conn: &impl ConnectionTrait,
    id: i64,
    published_only: bool,
) -> Result<BulletinView, DbError> {
    let mut query = projection()
        .column(Column::Content)
        .filter(Column::Id.eq(id));
    if published_only {
        query = query.filter(Column::Published.eq(true));
    }
    query
        .into_model::<BulletinView>()
        .one(conn)
        .await?
        .ok_or_else(not_found)
}

fn not_found() -> DbError {
    DbError::NotFound("not_found".into())
}

fn validate(title: &str, content: &str, published: bool) -> Result<(), DbError> {
    if title.is_empty()
        || title.chars().count() > 200
        || title.contains('\0')
        || content.contains('\0')
    {
        return Err(DbError::BadRequest("bad_request".into()));
    }
    if published && content.trim().is_empty() {
        return Err(DbError::BadRequest("bulletin_content_required".into()));
    }
    Ok(())
}

pub async fn create(
    conn: &impl TransactionTrait<Transaction = DatabaseTransaction>,
    operator_id: i64,
    title: String,
    content: String,
    cover_hash: Option<String>,
) -> Result<BulletinView, DbError> {
    let title = title.trim();
    validate(title, &content, false)?;
    let now = OffsetDateTime::now_utc();
    let tx = conn.begin().await?;
    let row = ActiveModel {
        title: Set(title.to_owned()),
        content: Set(content),
        cover_hash: Set(cover_hash),
        created_by: Set(Some(operator_id)),
        updated_by: Set(Some(operator_id)),
        published: Set(false),
        created_at: Set(now),
        updated_at: Set(now),
        ..Default::default()
    }
    .insert(&tx)
    .await?;
    let view = find_by_id(&tx, row.id, false).await?;
    tx.commit().await?;
    tracing::info!(
        resource = "bulletin",
        action = "create",
        id = row.id,
        operator_id,
        "database step completed"
    );
    Ok(view)
}

#[derive(Debug, Default)]
pub struct BulletinChanges {
    pub title: Option<String>,
    pub content: Option<String>,
    pub cover_hash: Option<Option<String>>,
    pub published: Option<bool>,
    pub pinned: Option<bool>,
}

/// Hold the row lock until the checked version is edited or deleted.
async fn lock_version(
    tx: &DatabaseTransaction,
    id: i64,
    updated_at: OffsetDateTime,
) -> Result<Model, DbError> {
    let model = Entity::find_by_id(id)
        .lock_exclusive()
        .one(tx)
        .await?
        .ok_or_else(not_found)?;
    if model.updated_at != updated_at {
        return Err(DbError::Conflict("bulletin_conflict".into()));
    }
    Ok(model)
}

pub async fn update(
    conn: &impl TransactionTrait<Transaction = DatabaseTransaction>,
    id: i64,
    updated_at: OffsetDateTime,
    operator_id: i64,
    changes: BulletinChanges,
) -> Result<BulletinView, DbError> {
    let tx = conn.begin().await?;
    let current = lock_version(&tx, id, updated_at).await?;
    let published = changes.published.unwrap_or(current.published);
    if !published && changes.pinned == Some(true) {
        return Err(DbError::BadRequest("bad_request".into()));
    }
    let title = changes.title.as_deref().map(str::trim);
    validate(
        title.unwrap_or(&current.title),
        changes.content.as_deref().unwrap_or(&current.content),
        published,
    )?;
    // PostgreSQL stores timestamps at microsecond precision.
    let now =
        OffsetDateTime::now_utc().max(updated_at.saturating_add(time::Duration::microseconds(1)));
    let pinned = published && changes.pinned.unwrap_or(current.pinned_at.is_some());
    let pinned_at = pinned.then_some(current.pinned_at.unwrap_or(now));
    let mut model = current.into_active_model();
    if let Some(title) = title {
        model.title = Set(title.to_owned());
    }
    if let Some(content) = changes.content {
        model.content = Set(content);
    }
    if let Some(cover) = changes.cover_hash {
        model.cover_hash = Set(cover);
    }
    model.published = Set(published);
    model.updated_by = Set(Some(operator_id));
    model.pinned_at = Set(pinned_at);
    model.updated_at = Set(now);
    model.update(&tx).await?;
    let view = find_by_id(&tx, id, false).await?;
    tx.commit().await?;
    tracing::info!(
        resource = "bulletin",
        action = "update",
        id,
        operator_id,
        published,
        pinned,
        "database step completed"
    );
    Ok(view)
}

pub async fn delete(
    conn: &impl TransactionTrait<Transaction = DatabaseTransaction>,
    id: i64,
    updated_at: OffsetDateTime,
) -> Result<(), DbError> {
    let tx = conn.begin().await?;
    lock_version(&tx, id, updated_at).await?;
    Entity::delete_by_id(id).exec(&tx).await?;
    tx.commit().await?;
    tracing::info!(
        resource = "bulletin",
        action = "delete",
        id,
        "database step completed"
    );
    Ok(())
}
