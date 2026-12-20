//! Web utility — `media` (shared HTTP helpers).

use axum::{
    body::Body,
    extract::Multipart,
    http::{HeaderValue, Response},
    response::IntoResponse,
};
use cds_db::{
    UserAccountView,
    sea_orm::{Set, Unchanged},
};
use cds_media::Media;
use mime::Mime;
use serde_json::json;

use crate::traits::{AppState, WebError};

const MAX_AVATAR_BYTES: usize = 5 * 1024 * 1024;
// Include room for multipart headers without reducing the advertised file
// limit.
pub(crate) const AVATAR_BODY_LIMIT: usize = MAX_AVATAR_BYTES + 16 * 1024;

async fn read_avatar(multipart: Multipart) -> Result<Vec<u8>, WebError> {
    let data = handle_multipart(multipart, mime::IMAGE).await?;
    if data.len() > MAX_AVATAR_BYTES {
        return Err(WebError::BadRequest(json!("size_too_large")));
    }
    cds_media::util::img_convert_to_webp(data)
        .await
        .map_err(|_| WebError::BadRequest(json!("invalid_mime_type")))
}

/// Identical avatars share the same media object across accounts and providers.
pub(crate) async fn store_avatar(
    state: &AppState,
    multipart: Multipart,
) -> Result<String, WebError> {
    let data = read_avatar(multipart).await?;
    let hash = cds_media::util::hash(data.clone());
    state
        .media
        .save("media".to_owned(), hash.clone(), data)
        .await?;
    Ok(hash)
}

pub(crate) async fn save_user_avatar(
    state: &AppState,
    user_id: i64,
    multipart: Multipart,
) -> Result<UserAccountView, WebError> {
    let hash = store_avatar(state, multipart).await?;
    set_user_avatar_hash(state, user_id, Some(hash)).await
}

pub(crate) async fn set_user_avatar_hash(
    state: &AppState,
    user_id: i64,
    avatar_hash: Option<String>,
) -> Result<UserAccountView, WebError> {
    Ok(cds_db::user::update(
        &state.db.conn,
        cds_db::user::ActiveModel {
            id: Unchanged(user_id),
            avatar_hash: Set(avatar_hash),
            ..Default::default()
        },
    )
    .await?)
}

/// Builds challenge attachment path.

pub fn build_challenge_attachment_path(challenge_id: i64) -> String {
    format!("challenges/{}/attachments", challenge_id)
}

pub(crate) const WRITEUP_FILENAME: &str = "writeup.pdf";

fn writeup_filename(files: &[(String, u64)]) -> Option<&str> {
    // A replacement can briefly coexist with a previous hash-named PDF.
    files
        .iter()
        .map(|(name, _)| name.as_str())
        .filter(|name| name.ends_with(".pdf"))
        .min_by_key(|name| *name != WRITEUP_FILENAME)
}

/// Returns the team's current submission, including legacy uploads.
pub async fn get_write_up(
    media: Media,
    game_id: i64,
    team_id: i64,
) -> Result<impl IntoResponse, WebError> {
    let path = format!("games/{}/teams/{}/writeup", game_id, team_id);
    match writeup_filename(&media.scan_dir(path.clone()).await?) {
        Some(filename) => {
            let buffer = media.get(path, filename.to_string()).await?;
            let filename = format!("writeup-{}-{}.pdf", game_id, team_id);
            Ok(Response::builder()
                .header(
                    "Content-Disposition",
                    &format!("inline; filename=\"{}\"", filename),
                )
                .header("Content-Type", HeaderValue::from_static("application/pdf"))
                .body(Body::from(buffer))?)
        }
        None => Err(WebError::NotFound(json!("not_found"))),
    }
}

/// Handles multipart.

pub async fn handle_multipart(
    mut multipart: Multipart,
    mime_type: mime::Name<'_>,
) -> Result<Vec<u8>, WebError> {
    while let Some(field) = multipart.next_field().await? {
        if field.file_name().is_some() {
            let content_type = match field.content_type() {
                Some(ct) => ct.to_string(),
                None => {
                    return Err(WebError::BadRequest(json!("missing_content_type")));
                }
            };

            let mime: Mime = match content_type.parse() {
                Ok(m) => m,
                Err(_) => {
                    return Err(WebError::BadRequest(json!("invalid_mime_type")));
                }
            };

            if mime.type_() != mime_type && mime.subtype() != mime_type {
                return Err(WebError::BadRequest(json!("forbidden_file_type")));
            }

            let data = match field.bytes().await {
                Ok(bytes) => bytes.to_vec(),
                Err(_err) => {
                    return Err(WebError::BadRequest(json!("size_too_large")));
                }
            };

            return Ok(data);
        }
    }

    Err(WebError::BadRequest(json!("no_file")))
}

#[cfg(test)]
mod tests {
    use axum::{
        Router,
        body::to_bytes,
        extract::DefaultBodyLimit,
        http::{Request, StatusCode},
        routing::post,
    };
    use tower::ServiceExt;

    use super::*;

    #[test]
    fn writeup_download_prefers_the_replacement_and_supports_legacy_files() {
        let mut files = vec![("legacy.pdf".to_owned(), 128)];
        assert_eq!(writeup_filename(&files), Some("legacy.pdf"));
        files.push((WRITEUP_FILENAME.to_owned(), 256));
        assert_eq!(writeup_filename(&files), Some(WRITEUP_FILENAME));
        assert_eq!(writeup_filename(&[]), None);
    }

    async fn upload(mime: &str, data: &[u8]) -> (StatusCode, Vec<u8>) {
        let mut body = format!(
            "--test\r\nContent-Disposition: form-data; name=\"file\"; filename=\"avatar.png\"\r\nContent-Type: {mime}\r\n\r\n"
        ).into_bytes();
        body.extend_from_slice(data);
        body.extend_from_slice(b"\r\n--test--\r\n");
        let request = Request::post("/")
            .header("Content-Type", "multipart/form-data; boundary=test")
            .body(Body::from(body))
            .unwrap();
        let response = Router::new()
            .route("/", post(read_avatar))
            .layer(DefaultBodyLimit::max(AVATAR_BODY_LIMIT))
            .oneshot(request)
            .await
            .unwrap();
        (
            response.status(),
            to_bytes(response.into_body(), AVATAR_BODY_LIMIT)
                .await
                .unwrap()
                .to_vec(),
        )
    }

    #[tokio::test]
    async fn avatars_validate_the_file_separately_from_multipart_headers() {
        let mut png = include_bytes!("../../../assets/embed/mail/logo.png").to_vec();
        png.resize(MAX_AVATAR_BYTES, 0);
        let (status, webp) = upload("image/png", &png).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(&webp[8..12], b"WEBP");

        png.push(0);
        for (mime, data, code) in [
            ("text/plain", b"text".as_slice(), "forbidden_file_type"),
            ("image/png", b"bad".as_slice(), "invalid_mime_type"),
            ("image/png", png.as_slice(), "size_too_large"),
        ] {
            let (status, body) = upload(mime, data).await;
            assert_eq!(status, StatusCode::BAD_REQUEST);
            assert_eq!(
                serde_json::from_slice::<serde_json::Value>(&body).unwrap()["code"],
                code
            );
        }
    }
}
