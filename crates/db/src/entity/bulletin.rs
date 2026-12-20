//! Site-wide announcements. Publication and pinning are independent of editing.

use sea_orm::entity::prelude::*;

#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "bulletins")]
pub struct Model {
    #[sea_orm(primary_key)]
    pub id: i64,
    pub title: String,
    #[sea_orm(column_type = "Text")]
    pub content: String,
    pub cover_hash: Option<String>,
    pub created_by: Option<i64>,
    pub updated_by: Option<i64>,
    pub published: bool,
    pub pinned_at: Option<time::OffsetDateTime>,
    pub created_at: time::OffsetDateTime,
    pub updated_at: time::OffsetDateTime,
}

impl ActiveModelBehavior for ActiveModel {}
