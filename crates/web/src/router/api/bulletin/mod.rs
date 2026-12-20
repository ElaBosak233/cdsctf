//! Anonymous, read-only access to published site bulletins.

use std::sync::{Arc, LazyLock};

use axum::{Json, extract::State};
use cds_db::{
    BulletinView,
    bulletin::{self, FindBulletinsOptions},
};
use regex::Regex;
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use utoipa_axum::{router::OpenApiRouter, routes};

use crate::{
    extract::{Path, Query},
    traits::{AppState, WebError},
};

pub(super) fn router() -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::new()
        .routes(routes!(list_bulletins))
        .routes(routes!(get_bulletin))
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
struct ListBulletinsRequest {
    page: Option<u32>,
    size: Option<u64>,
}

#[derive(Serialize, utoipa::ToSchema)]
pub(super) struct BulletinSummary {
    id: i64,
    title: String,
    excerpt: String,
    cover_hash: Option<String>,
    created_by: Option<i64>,
    created_by_name: Option<String>,
    created_by_avatar_hash: Option<String>,
    updated_by: Option<i64>,
    updated_by_name: Option<String>,
    updated_by_avatar_hash: Option<String>,
    published: bool,
    #[serde(with = "cds_db::time_format::option")]
    pinned_at: Option<OffsetDateTime>,
    #[serde(with = "cds_db::time_format")]
    created_at: OffsetDateTime,
    #[serde(with = "cds_db::time_format")]
    updated_at: OffsetDateTime,
}

#[derive(Serialize, utoipa::ToSchema)]
pub(super) struct Bulletin {
    #[serde(flatten)]
    summary: BulletinSummary,
    content: String,
}

#[derive(Serialize, utoipa::ToSchema)]
pub(super) struct BulletinResponse {
    bulletin: Bulletin,
}

#[derive(Serialize, utoipa::ToSchema)]
pub(super) struct ListBulletinsResponse {
    bulletins: Vec<BulletinSummary>,
    total: u64,
}

// Keep plain-text teasers bounded and avoid exposing inline image URLs.
// The original Markdown is served only by the detail endpoints.
fn excerpt(content: &str) -> String {
    static MARKUP: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?m)^\s*(?:#{1,6}|>|[-*+])\s+|!?\[([^\]\n]*)\]\([^)]*(?:\)|\z)|</?[a-zA-Z][^>]*>|\x60+|\*\*|~~").unwrap()
    });
    let prefix = content.chars().take(4096).collect::<String>();
    let plain = MARKUP.replace_all(&prefix, "$1");
    let text = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().nth(180).is_some() {
        let start = text.chars().take(179).collect::<String>();
        format!("{}…", start.trim_end())
    } else {
        text
    }
}

impl From<BulletinView> for Bulletin {
    fn from(row: BulletinView) -> Self {
        Self {
            summary: BulletinSummary {
                id: row.id,
                title: row.title,
                excerpt: excerpt(&row.content),
                cover_hash: row.cover_hash,
                created_by: row.created_by,
                created_by_name: row.created_by_name,
                created_by_avatar_hash: row.created_by_avatar_hash,
                updated_by: row.updated_by,
                updated_by_name: row.updated_by_name,
                updated_by_avatar_hash: row.updated_by_avatar_hash,
                published: row.published,
                pinned_at: row.pinned_at,
                created_at: row.created_at,
                updated_at: row.updated_at,
            },
            content: row.content,
        }
    }
}

impl From<BulletinView> for BulletinResponse {
    fn from(row: BulletinView) -> Self {
        Self {
            bulletin: row.into(),
        }
    }
}

pub(super) fn filters(
    page: Option<u32>,
    size: Option<u64>,
    published: Option<bool>,
) -> FindBulletinsOptions {
    FindBulletinsOptions {
        published,
        page: page.unwrap_or(1).max(1),
        size: size.unwrap_or(10).clamp(1, 100),
        ..Default::default()
    }
}

pub(super) async fn list(
    state: &AppState,
    options: FindBulletinsOptions,
) -> Result<Json<ListBulletinsResponse>, WebError> {
    let (records, total) = bulletin::find(&state.db.conn, options).await?;
    let bulletins = records
        .into_iter()
        .map(|row| Bulletin::from(row).summary)
        .collect();
    Ok(Json(ListBulletinsResponse { bulletins, total }))
}

impl From<ListBulletinsRequest> for FindBulletinsOptions {
    fn from(params: ListBulletinsRequest) -> Self {
        filters(params.page, params.size, Some(true))
    }
}

#[utoipa::path(
    get,
    path = "/",
    tag = "bulletin",
    params(ListBulletinsRequest),
    responses(
        (status = 200, description = "Published bulletins, pinned first", body = ListBulletinsResponse),
        (status = 400, description = "Invalid filters", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "list_bulletins"))]
async fn list_bulletins(
    State(state): State<Arc<AppState>>,
    Query(params): Query<ListBulletinsRequest>,
) -> Result<Json<ListBulletinsResponse>, WebError> {
    list(&state, params.into()).await
}

#[utoipa::path(
    get,
    path = "/{bulletin_id}",
    tag = "bulletin",
    params(("bulletin_id" = i64, Path, description = "Bulletin id")),
    responses(
        (status = 200, description = "Published bulletin", body = BulletinResponse),
        (status = 404, description = "Bulletin not found", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_bulletin", bulletin_id))]
async fn get_bulletin(
    State(state): State<Arc<AppState>>,
    Path(bulletin_id): Path<i64>,
) -> Result<Json<BulletinResponse>, WebError> {
    let row = bulletin::find_by_id(&state.db.conn, bulletin_id, true).await?;
    Ok(Json(row.into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn public_filters_ignore_search_and_never_include_drafts() {
        let uri = "/bulletins?q=%237&published=false&page=0&size=500"
            .parse()
            .unwrap();
        let query = axum::extract::Query::<ListBulletinsRequest>::try_from_uri(&uri).unwrap();
        let options = FindBulletinsOptions::from(query.0);
        assert_eq!(options.published, Some(true));
        assert_eq!((options.id, options.keyword), (None, None));
        assert_eq!((options.page, options.size), (1, 100));
    }

    #[test]
    fn summaries_are_plain_text_bounded_by_unicode_characters() {
        assert_eq!(
            excerpt("# 公告\n\n**欢迎** [报名](https://example.test) ![](image.png)"),
            "公告 欢迎 报名"
        );
        assert_eq!(excerpt(&"题".repeat(500)), format!("{}…", "题".repeat(179)));
    }
}
