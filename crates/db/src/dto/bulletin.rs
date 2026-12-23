use sea_orm::FromQueryResult;
use time::OffsetDateTime;

/// Joined bulletin data. List queries only retrieve a prefix of the Markdown
/// for generating a plain-text excerpt.
#[derive(Debug, FromQueryResult)]
pub struct BulletinView {
    pub id: i64,
    pub title: String,
    pub content: String,
    pub cover_hash: Option<String>,
    pub created_by: Option<i64>,
    pub created_by_name: Option<String>,
    pub created_by_avatar_hash: Option<String>,
    pub updated_by: Option<i64>,
    pub updated_by_name: Option<String>,
    pub updated_by_avatar_hash: Option<String>,
    pub published: bool,
    pub pinned_at: Option<OffsetDateTime>,
    pub created_at: OffsetDateTime,
    pub updated_at: OffsetDateTime,
}
