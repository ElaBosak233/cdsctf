//! Database access for `note` — SeaORM queries, updates, and DTOs.

use std::str::FromStr;

use sea_orm::{
    ActiveModelTrait, ColumnTrait, Condition, ConnectionTrait, DatabaseTransaction,
    EntityLoaderTrait, EntityTrait, Order, PaginatorTrait, QueryFilter, QueryOrder, QuerySelect,
    QueryTrait, Set, TransactionTrait, prelude::Expr, sea_query::extension::postgres::PgExpr,
};
use time::OffsetDateTime;

pub(crate) use crate::entity::note::{Column, Entity};
pub use crate::{dto::note::NoteView, entity::note::ActiveModel};
use crate::{
    entity::{challenge, user},
    traits::DbError,
};

impl TryFrom<crate::entity::note::ModelEx> for NoteView {
    type Error = DbError;

    fn try_from(note: crate::entity::note::ModelEx) -> Result<Self, Self::Error> {
        let user = note.user.as_ref().ok_or_else(|| {
            DbError::Other(anyhow::anyhow!(
                "note {} was loaded without its user relation",
                note.id
            ))
        })?;
        let challenge = note.challenge.as_ref().ok_or_else(|| {
            DbError::Other(anyhow::anyhow!(
                "note {} was loaded without its challenge relation",
                note.id
            ))
        })?;

        Ok(Self {
            id: note.id,
            content: note.content,
            public: note.public,
            user_id: note.user_id,
            user_name: user.name.clone(),
            user_avatar_hash: user.avatar_hash.clone(),
            challenge_id: note.challenge_id,
            challenge_title: challenge.title.clone(),
            challenge_category: challenge.category,
            created_at: note.created_at,
            updated_at: note.updated_at,
        })
    }
}

#[derive(Clone, Debug, Default)]
pub struct FindNotesOptions {
    pub id: Option<i64>,
    pub keyword: Option<String>,
    pub user_id: Option<i64>,
    pub challenge_id: Option<i64>,
    pub public: Option<bool>,
    pub page: Option<u64>,
    pub size: Option<u64>,
    pub sorts: Option<String>,
}

/// Queries rows using filter options and returns `(rows, total_count)`.
pub async fn find(
    conn: &impl ConnectionTrait,
    FindNotesOptions {
        id,
        keyword,
        user_id,
        challenge_id,
        public,
        page,
        size,
        sorts,
    }: FindNotesOptions,
) -> Result<(Vec<NoteView>, u64), DbError> {
    let mut loader = Entity::load()
        .with(crate::entity::user::Entity)
        .with(crate::entity::challenge::Entity);

    if let Some(id) = id {
        loader = loader.filter(Column::Id.eq(id));
    }

    if let Some(user_id) = user_id {
        loader = loader.filter(Column::UserId.eq(user_id));
    }

    if let Some(challenge_id) = challenge_id {
        loader = loader.filter(Column::ChallengeId.eq(challenge_id));
    }

    if let Some(public) = public {
        loader = loader.filter(Column::Public.eq(public));
    }

    if let Some(keyword) = keyword {
        let pattern = super::literal_search_pattern(&keyword);
        // The loader counts notes before it joins the related models.
        let authors = user::Entity::find()
            .select_only()
            .column(user::Column::Id)
            .filter(
                Condition::any()
                    .add(Expr::col(user::Column::Name).ilike(&pattern))
                    .add(Expr::col(user::Column::Username).ilike(&pattern)),
            )
            .into_query();
        let challenges = challenge::Entity::find()
            .select_only()
            .column(challenge::Column::Id)
            .filter(Expr::col(challenge::Column::Title).ilike(&pattern))
            .into_query();
        loader = loader.filter(
            Condition::any()
                .add(Expr::col((Entity, Column::Content)).ilike(&pattern))
                .add(Column::UserId.in_subquery(authors))
                .add(Column::ChallengeId.in_subquery(challenges)),
        );
    }

    if let Some(sorts) = sorts {
        let sorts = sorts.split(",").collect::<Vec<&str>>();
        for sort in sorts {
            let col = match Column::from_str(sort.replace("-", "").as_str()) {
                Ok(col) => col,
                Err(_) => continue,
            };
            if sort.starts_with("-") {
                loader = loader.order_by(col, Order::Desc);
            } else {
                loader = loader.order_by(col, Order::Asc);
            }
        }
    }

    let (models, total) = match (page, size) {
        (Some(_), Some(0)) => {
            let total = loader.clone().paginate(conn, 1).num_items().await?;
            (Vec::new(), total)
        }
        (Some(page), Some(size)) => {
            let paginator = loader.paginate(conn, size);
            let total = paginator.num_items().await?;
            let models = paginator.fetch_page(page.saturating_sub(1)).await?;
            (models, total)
        }
        _ => {
            let models = loader.all(conn).await?;
            let total = models.len() as u64;
            (models, total)
        }
    };

    let notes = models
        .into_iter()
        .map(NoteView::try_from)
        .collect::<Result<Vec<_>, _>>()?;

    Ok((notes, total))
}

/// Looks up by id.

pub async fn find_by_id(
    conn: &impl ConnectionTrait,
    note_id: i64,
) -> Result<Option<NoteView>, DbError> {
    Ok(Entity::load()
        .with(crate::entity::user::Entity)
        .with(crate::entity::challenge::Entity)
        .filter(Column::Id.eq(note_id))
        .one(conn)
        .await?
        .map(NoteView::try_from)
        .transpose()?)
}

/// Looks up by user id and challenge id.

pub async fn find_by_user_id_and_challenge_id(
    conn: &impl ConnectionTrait,
    user_id: i64,
    challenge_id: i64,
) -> Result<Option<NoteView>, DbError> {
    Ok(Entity::load()
        .with(crate::entity::user::Entity)
        .with(crate::entity::challenge::Entity)
        .filter(Column::UserId.eq(user_id))
        .filter(Column::ChallengeId.eq(challenge_id))
        .one(conn)
        .await?
        .map(NoteView::try_from)
        .transpose()?)
}

/// Inserts a new row and returns the persisted model.
pub async fn create(conn: &impl ConnectionTrait, model: ActiveModel) -> Result<NoteView, DbError> {
    let note = model.insert(conn).await?;
    tracing::info!(
        resource = "note",
        action = "create",
        note_id = note.id,
        user_id = note.user_id,
        challenge_id = note.challenge_id,
        public = ?note.public,
        "database step completed",
    );

    Ok(find_by_id(conn, note.id)
        .await?
        .ok_or_else(|| DbError::NotFound(format!("note_{}", note.id)))?)
}

/// Applies an active model update to the database.
pub async fn update(conn: &impl ConnectionTrait, model: ActiveModel) -> Result<NoteView, DbError> {
    let changed_fields = [
        ("content", model.content.is_set()),
        ("public", model.public.is_set()),
        ("user_id", model.user_id.is_set()),
        ("challenge_id", model.challenge_id.is_set()),
    ]
    .into_iter()
    .filter_map(|(name, changed)| changed.then_some(name))
    .collect::<Vec<_>>();
    let note = model.update(conn).await?;
    tracing::info!(
        resource = "note",
        action = "update",
        changed_fields = ?changed_fields,
        note_id = note.id,
        user_id = note.user_id,
        challenge_id = note.challenge_id,
        public = ?note.public,
        "database step completed",
    );

    Ok(find_by_id(conn, note.id)
        .await?
        .ok_or_else(|| DbError::NotFound(format!("note_{}", note.id)))?)
}

fn version_filter(note_id: i64, updated_at: OffsetDateTime) -> Result<Condition, DbError> {
    // PostgreSQL timestamps have microsecond precision. Don't truncate an
    // unmatched version into a match when binding the query parameter.
    if !updated_at.nanosecond().is_multiple_of(1_000) {
        return Err(DbError::Conflict("note_conflict".into()));
    }
    Ok(Condition::all()
        .add(Column::Id.eq(note_id))
        .add(Column::UpdatedAt.eq(updated_at)))
}

fn next_version(previous: OffsetDateTime) -> OffsetDateTime {
    OffsetDateTime::now_utc().max(previous.saturating_add(time::Duration::microseconds(1)))
}

/// Save an existing draft without recreating a deleted note or overwriting
/// moderation.
pub async fn update_if_current(
    conn: &impl TransactionTrait<Transaction = DatabaseTransaction>,
    user_id: i64,
    challenge_id: i64,
    note_id: i64,
    updated_at: OffsetDateTime,
    content: String,
    public: bool,
) -> Result<NoteView, DbError> {
    let version = version_filter(note_id, updated_at)?;
    // Hold the write lock until the response contains this edit's version.
    let tx = conn.begin().await?;
    let result = Entity::update_many()
        .set(ActiveModel {
            content: Set(content),
            public: Set(public),
            updated_at: Set(next_version(updated_at)),
            ..Default::default()
        })
        .filter(version)
        .filter(Column::UserId.eq(user_id))
        .filter(Column::ChallengeId.eq(challenge_id))
        .exec(&tx)
        .await?;
    if result.rows_affected == 0 {
        return Err(DbError::Conflict("note_conflict".into()));
    }
    let note = find_by_id(&tx, note_id)
        .await?
        .ok_or_else(|| DbError::Conflict("note_conflict".into()))?;
    tx.commit().await?;
    Ok(note)
}

async fn check_moderation_result(
    conn: &impl ConnectionTrait,
    note_id: i64,
    rows_affected: u64,
) -> Result<(), DbError> {
    if rows_affected != 0 {
        return Ok(());
    }
    if Entity::find_by_id(note_id).count(conn).await? == 0 {
        return Err(DbError::NotFound("note_not_found".into()));
    }
    Err(DbError::Conflict("note_conflict".into()))
}

/// Only change visibility if the reviewed version is still public.
pub async fn make_private(
    conn: &impl ConnectionTrait,
    note_id: i64,
    updated_at: OffsetDateTime,
) -> Result<(), DbError> {
    let result = Entity::update_many()
        .set(ActiveModel {
            public: Set(false),
            updated_at: Set(next_version(updated_at)),
            ..Default::default()
        })
        .filter(version_filter(note_id, updated_at)?)
        .filter(Column::Public.eq(true))
        .exec(conn)
        .await?;
    check_moderation_result(conn, note_id, result.rows_affected).await?;
    tracing::info!(
        resource = "note",
        action = "make_private",
        note_id,
        "database step completed"
    );
    Ok(())
}

/// Delete only the note version reviewed by the moderator.
pub async fn delete(
    conn: &impl ConnectionTrait,
    note_id: i64,
    updated_at: OffsetDateTime,
) -> Result<(), DbError> {
    let result = Entity::delete_many()
        .filter(version_filter(note_id, updated_at)?)
        .exec(conn)
        .await?;
    check_moderation_result(conn, note_id, result.rows_affected).await?;
    tracing::info!(
        resource = "note",
        action = "delete",
        note_id = note_id,
        "resource step completed"
    );

    Ok(())
}
