//! Database access for `challenge` — SeaORM queries, updates, and DTOs.

use std::{
    collections::{BTreeSet, HashMap, HashSet},
    str::FromStr,
};

use sea_orm::{
    ActiveModelTrait, ColumnTrait, Condition, ConnectionTrait, EntityName, EntityTrait,
    FromQueryResult, Iden as _, JoinType, Order, PaginatorTrait, QueryFilter, QueryOrder,
    QuerySelect, QueryTrait, RelationTrait, Set, Statement, prelude::Expr,
    sea_query::extension::postgres::PgExpr,
};

pub(crate) use crate::entity::challenge::{Column, Entity};
use crate::traits::DbError;
pub use crate::{
    dto::challenge::{ChallengeDetail, ChallengeSummary, ChallengeView},
    entity::challenge::{ActiveModel, Container, EnvVar, Instance, Model, Port},
};

#[derive(Clone, Debug, Default)]
pub struct FindChallengeOptions {
    pub id: Option<i64>,
    pub title: Option<String>,
    pub keyword: Option<String>,
    pub category: Option<i32>,
    pub tag: Option<String>,
    pub public: Option<bool>,
    pub has_instance: Option<bool>,
    pub page: Option<u64>,
    pub size: Option<u64>,
    pub sorts: Option<String>,
}

#[derive(Clone, Debug, FromQueryResult)]
struct AuthorInfo {
    id: i64,
    display_name: String,
    avatar_hash: Option<String>,
}

async fn hydrate_details(
    conn: &impl ConnectionTrait,
    models: Vec<Model>,
) -> Result<Vec<ChallengeDetail>, DbError> {
    let author_ids: Vec<i64> = models
        .iter()
        .flat_map(|m| [m.created_by, m.updated_by])
        .flatten()
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();

    let authors: HashMap<i64, AuthorInfo> = if author_ids.is_empty() {
        HashMap::new()
    } else {
        let stmt = Statement::from_sql_and_values(
            conn.get_database_backend(),
            r#"
                SELECT
                    id,
                    COALESCE(NULLIF(name, ''), username) AS display_name,
                    avatar_hash
                FROM users
                WHERE id = ANY($1)
            "#,
            [author_ids.into()],
        );
        AuthorInfo::find_by_statement(stmt)
            .all(conn)
            .await?
            .into_iter()
            .map(|author| (author.id, author))
            .collect()
    };

    Ok(models
        .into_iter()
        .map(|model| {
            let creator = model.created_by.and_then(|id| authors.get(&id));
            let editor = model.updated_by.and_then(|id| authors.get(&id));
            ChallengeDetail {
                id: model.id,
                title: model.title,
                description: model.description,
                category: model.category,
                tags: model.tags,
                has_instance: model.has_instance,
                has_attachment: model.has_attachment,
                public: model.public,
                has_writeup: model.has_writeup,
                instance: model.instance,
                checker: model.checker,
                writeup: model.writeup,
                created_by: model.created_by,
                created_by_name: creator.map(|u| u.display_name.clone()),
                created_by_avatar_hash: creator.and_then(|u| u.avatar_hash.clone()),
                updated_by: model.updated_by,
                updated_by_name: editor.map(|u| u.display_name.clone()),
                updated_by_avatar_hash: editor.and_then(|u| u.avatar_hash.clone()),
                deleted_at: model.deleted_at,
                created_at: model.created_at,
                updated_at: model.updated_at,
            }
        })
        .collect())
}

/// Checks whether a challenge is public or available through an active game
/// in which the user is a passed team member.
pub async fn can_user_access(
    conn: &impl ConnectionTrait,
    user_id: i64,
    challenge_id: i64,
) -> Result<bool, DbError> {
    Ok(
        user_access_query(user_id, challenge_id, time::OffsetDateTime::now_utc())
            .count(conn)
            .await?
            > 0,
    )
}

fn user_access_query(
    user_id: i64,
    challenge_id: i64,
    now: time::OffsetDateTime,
) -> sea_orm::Select<Entity> {
    let active_game_access = active_game_access_query(user_id, challenge_id, now)
        .select_only()
        .column(crate::entity::game::Column::Id)
        .into_query();

    Entity::find_by_id(challenge_id).filter(
        Condition::any()
            .add(Column::Public.eq(true))
            .add(Expr::exists(active_game_access)),
    )
}

fn active_game_access_query(
    user_id: i64,
    challenge_id: i64,
    now: time::OffsetDateTime,
) -> sea_orm::Select<crate::entity::game::Entity> {
    crate::entity::game::Entity::find()
        .join(
            JoinType::InnerJoin,
            crate::entity::game_challenge::Relation::Game.def().rev(),
        )
        .join(
            JoinType::InnerJoin,
            crate::entity::team::Relation::Game.def().rev(),
        )
        .join(
            JoinType::InnerJoin,
            crate::entity::team_user::Relation::Team.def().rev(),
        )
        .filter(crate::entity::game_challenge::Column::ChallengeId.eq(challenge_id))
        .filter(crate::entity::team_user::Column::UserId.eq(user_id))
        .filter(crate::entity::team::Column::State.eq(crate::entity::team::State::Passed))
        .filter(crate::entity::game::Column::Enabled.eq(true))
        .filter(crate::entity::game::Column::Paused.eq(false))
        .filter(crate::entity::game::Column::StartedAt.lte(now))
        .filter(crate::entity::game::Column::EndedAt.gte(now))
}

/// Queries single-table projections using filter options and returns
/// `(rows, total_count)`.
pub async fn find<T>(
    conn: &impl ConnectionTrait,
    FindChallengeOptions {
        id,
        title,
        keyword,
        category,
        tag,
        public,
        has_instance,
        page,
        size,
        sorts,
    }: FindChallengeOptions,
) -> Result<(Vec<T>, u64), DbError>
where
    T: FromQueryResult, {
    let mut sql = Entity::find();

    if let Some(id) = id {
        sql = sql.filter(Column::Id.eq(id));
    }

    if let Some(title) = title {
        sql = sql.filter(Column::Title.contains(title));
    }

    if let Some(keyword) = keyword {
        sql = sql.filter(Expr::col(Column::Title).ilike(super::literal_search_pattern(&keyword)));
    }

    if let Some(category) = category {
        sql = sql.filter(Column::Category.eq(category));
    }

    if let Some(tag) = tag {
        sql = sql.filter(Expr::cust_with_expr(
            format!(
                "\"{}\".\"{}\" @> $1::text[]",
                Entity.table_name(),
                Column::Tags.to_string()
            ),
            vec![tag],
        ))
    }

    if let Some(public) = public {
        sql = sql.filter(Column::Public.eq(public));
    }

    if let Some(has_instance) = has_instance {
        sql = sql.filter(Column::HasInstance.eq(has_instance));
    }

    sql = sql.filter(Column::DeletedAt.is_null());

    let total = sql.clone().count(conn).await?;

    if let Some(sorts) = sorts {
        let sorts = sorts.split(",").collect::<Vec<&str>>();
        for sort in sorts {
            let col = match Column::from_str(sort.replace("-", "").as_str()) {
                Ok(col) => col,
                Err(_) => continue,
            };
            if sort.starts_with("-") {
                sql = sql.order_by(col, Order::Desc);
            } else {
                sql = sql.order_by(col, Order::Asc);
            }
        }
    }

    if let (Some(page), Some(size)) = (page, size) {
        let offset = std::cmp::min(page.saturating_sub(1).saturating_mul(size), i64::MAX as u64);
        sql = sql.order_by_asc(Column::Id).offset(offset).limit(size);
    }

    let challenges = sql.into_model::<T>().all(conn).await?;

    Ok((challenges, total))
}

/// Queries full admin [`ChallengeDetail`] rows with hydrated creator and last
/// editor profiles.
pub async fn find_details(
    conn: &impl ConnectionTrait,
    options: FindChallengeOptions,
) -> Result<(Vec<ChallengeDetail>, u64), DbError> {
    let (models, total) = find::<Model>(conn, options).await?;
    let details = hydrate_details(conn, models).await?;
    Ok((details, total))
}

/// Batch-loads challenge titles and categories keyed by ID.
pub async fn find_display_by_ids(
    conn: &impl ConnectionTrait,
    ids: impl IntoIterator<Item = i64>,
) -> Result<HashMap<i64, (String, i32)>, DbError> {
    let ids: HashSet<_> = ids.into_iter().collect();
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    Ok(Entity::find()
        .select_only()
        .columns([Column::Id, Column::Title, Column::Category])
        .filter(Column::Id.is_in(ids))
        .into_tuple::<(i64, String, i32)>()
        .all(conn)
        .await?
        .into_iter()
        .map(|(id, name, detail)| (id, (name, detail)))
        .collect())
}

/// Check whether a challenge still exists without loading its private data.
pub async fn exists(conn: &impl ConnectionTrait, challenge_id: i64) -> Result<bool, DbError> {
    Ok(Entity::find_by_id(challenge_id)
        .filter(Column::DeletedAt.is_null())
        .count(conn)
        .await?
        > 0)
}

/// Looks up a single-table projection by id.
pub async fn find_by_id<T>(
    conn: &impl ConnectionTrait,
    challenge_id: i64,
) -> Result<Option<T>, DbError>
where
    T: FromQueryResult, {
    Ok(Entity::find_by_id(challenge_id)
        .filter(Column::DeletedAt.is_null())
        .into_model::<T>()
        .one(conn)
        .await?)
}

/// Looks up one hydrated [`ChallengeDetail`] (with creator and last editor
/// metadata) by id.
pub async fn find_detail_by_id(
    conn: &impl ConnectionTrait,
    challenge_id: i64,
) -> Result<Option<ChallengeDetail>, DbError> {
    let Some(model) = find_by_id::<Model>(conn, challenge_id).await? else {
        return Ok(None);
    };
    Ok(hydrate_details(conn, vec![model]).await?.into_iter().next())
}

/// Counts rows that match optional filters.
pub async fn count(conn: &impl ConnectionTrait) -> Result<u64, DbError> {
    Ok(Entity::find()
        .filter(Column::DeletedAt.is_null())
        .count(conn)
        .await?)
}

/// Inserts a new challenge and returns the hydrated [`ChallengeDetail`].
pub async fn create(
    conn: &impl ConnectionTrait,
    model: ActiveModel,
) -> Result<ChallengeDetail, DbError> {
    let challenge = model.insert(conn).await?;
    tracing::info!(
        resource = "challenge",
        action = "create",
        challenge_id = challenge.id,
        created_by = ?challenge.created_by,
        title = ?challenge.title,
        category = ?challenge.category,
        public = ?challenge.public,
        has_instance = ?challenge.has_instance,
        has_attachment = ?challenge.has_attachment,
        "database step completed",
    );

    find_detail_by_id(conn, challenge.id)
        .await?
        .ok_or_else(|| DbError::NotFound(format!("challenge_{}", challenge.id)))
}

/// Applies an active model update and returns the hydrated [`ChallengeDetail`].
pub async fn update(
    conn: &impl ConnectionTrait,
    model: ActiveModel,
) -> Result<ChallengeDetail, DbError> {
    let changed_fields = [
        ("title", model.title.is_set()),
        ("description", model.description.is_set()),
        ("category", model.category.is_set()),
        ("tags", model.tags.is_set()),
        ("has_instance", model.has_instance.is_set()),
        ("has_attachment", model.has_attachment.is_set()),
        ("has_writeup", model.has_writeup.is_set()),
        ("public", model.public.is_set()),
        ("instance", model.instance.is_set()),
        ("checker", model.checker.is_set()),
        ("writeup", model.writeup.is_set()),
        ("updated_by", model.updated_by.is_set()),
        ("deleted_at", model.deleted_at.is_set()),
    ]
    .into_iter()
    .filter_map(|(name, changed)| changed.then_some(name))
    .collect::<Vec<_>>();
    let challenge = model.update(conn).await?;
    tracing::info!(
        resource = "challenge",
        action = "update",
        changed_fields = ?changed_fields,
        challenge_id = challenge.id,
        updated_by = ?challenge.updated_by,
        title = ?challenge.title,
        category = ?challenge.category,
        public = ?challenge.public,
        has_instance = ?challenge.has_instance,
        has_attachment = ?challenge.has_attachment,
        "database step completed",
    );

    find_detail_by_id(conn, challenge.id)
        .await?
        .ok_or_else(|| DbError::NotFound(format!("challenge_{}", challenge.id)))
}

/// Bumps `updated_by` and `updated_at` when an out-of-row challenge asset
/// (such as an attachment file) is modified.
pub async fn touch_editor(
    conn: &impl ConnectionTrait,
    challenge_id: i64,
    operator_id: Option<i64>,
) -> Result<(), DbError> {
    let _ = ActiveModel {
        id: Set(challenge_id),
        updated_by: Set(operator_id),
        ..Default::default()
    }
    .update(conn)
    .await?;

    Ok(())
}

/// Soft-deletes a challenge and records the operator who deleted it.
pub async fn delete(
    conn: &impl ConnectionTrait,
    challenge_id: i64,
    operator_id: Option<i64>,
) -> Result<(), DbError> {
    let challenge = find_by_id::<Model>(conn, challenge_id)
        .await?
        .ok_or_else(|| DbError::NotFound(format!("challenge_{challenge_id}")))?;

    let now = time::OffsetDateTime::now_utc();
    let result = Entity::update_many()
        .set(ActiveModel {
            updated_by: Set(operator_id),
            updated_at: Set(now),
            deleted_at: Set(Some(now)),
            ..Default::default()
        })
        .filter(Column::Id.eq(challenge_id))
        .filter(Column::DeletedAt.is_null())
        .exec(conn)
        .await?;
    if result.rows_affected == 0 {
        return Err(DbError::NotFound(format!("challenge_{challenge_id}")));
    }
    tracing::info!(
        resource = "challenge",
        action = "delete",
        challenge_id,
        updated_by = ?operator_id,
        title = ?challenge.title,
        "database step completed",
    );

    Ok(())
}

#[cfg(test)]
mod tests {
    use sea_orm::{DbBackend, QueryTrait};

    use super::{active_game_access_query, user_access_query};

    #[test]
    fn active_game_access_query_covers_membership_state_and_time() {
        let now = time::OffsetDateTime::from_unix_timestamp(1_000).unwrap();
        let statement = active_game_access_query(7, 9, now).build(DbBackend::Postgres);

        assert!(statement.sql.contains("INNER JOIN \"game_challenges\""));
        assert!(statement.sql.contains("INNER JOIN \"teams\""));
        assert!(statement.sql.contains("INNER JOIN \"team_users\""));
        assert!(statement.sql.contains("\"challenge_id\" = $1"));
        assert!(statement.sql.contains("\"user_id\" = $2"));
        assert!(statement.sql.contains("\"state\" = $3"));
        assert!(statement.sql.contains("\"enabled\" = $4"));
        assert!(statement.sql.contains("\"paused\" = $5"));
        assert!(statement.sql.contains("\"started_at\" <= $6"));
        assert!(statement.sql.contains("\"ended_at\" >= $7"));
        assert_eq!(statement.values.unwrap().0.len(), 7);
    }

    #[test]
    fn user_access_query_combines_public_and_game_access_in_one_statement() {
        let now = time::OffsetDateTime::from_unix_timestamp(1_000).unwrap();
        let statement = user_access_query(7, 9, now).build(DbBackend::Postgres);

        assert_eq!(statement.sql.matches("SELECT").count(), 2);
        assert!(statement.sql.contains("\"challenges\".\"id\" = $1"));
        assert!(statement.sql.contains("\"challenges\".\"public\" = $2"));
        assert!(statement.sql.contains(" OR EXISTS(SELECT"));
        assert_eq!(statement.values.unwrap().0.len(), 9);
    }
}
