//! HTTP routing for `instance` — Axum router wiring and OpenAPI route
//! registration.

/// Defines the `instance_id` submodule (see sibling `*.rs` files).
mod instance_id;

use std::{collections::BTreeMap, sync::Arc};

use axum::{Json, Router, extract::State, http::StatusCode};
use cds_cluster::metadata::InstanceMode;
use cds_db::{Permission, TeamUserView, UserAccountView, team_user::FindTeamUserOptions};
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::{
    extract::{Extension, Json as ReqJson, Query},
    middleware::auth::{basic_operator, require_permissions},
    traits::{AppState, AuthPrincipal, WebError},
    util::cluster::{Instance, instance_host, project_instances},
};

/// Nests under [`OpenApiRouter::nest("/instances", ...)`]; paths are relative
/// to `/instances`.
pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::from(Router::new().with_state(state.clone()))
        .routes(routes!(list_instances).with_state(state.clone()))
        .routes(routes!(create_instance).with_state(state.clone()))
        .nest("/{instance_id}", instance_id::router(state.clone()))
}

#[derive(Clone, Debug, Serialize, Deserialize, utoipa::ToSchema, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
pub struct GetInstanceRequest {
    pub id: Option<String>,
    pub user_id: Option<i64>,
    pub team_id: Option<i64>,
    pub game_id: Option<i64>,
    pub challenge_id: Option<i64>,
    /// Requests instances created by the caller for administrative testing.
    pub debug: Option<bool>,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct ListInstancesResponse {
    pub instances: Vec<Instance>,
}

fn instance_operator(principal: &AuthPrincipal, debug: bool) -> Result<&UserAccountView, WebError> {
    if !debug {
        return basic_operator(principal);
    }
    let operator = principal
        .operator
        .as_ref()
        .ok_or(WebError::Unauthorized(json!("unauthorized")))?;
    require_permissions(operator, &[Permission::ManagementChallenge])?;
    Ok(operator)
}

/// Lists instances matching label filters (collection query).
#[utoipa::path(
    get,
    path = "/",
    tag = "instance",
    params(GetInstanceRequest),
    responses(
        (status = 200, description = "Matching challenge instances", body = ListInstancesResponse),
        (status = 400, description = "Bad request", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Forbidden", body = crate::traits::ErrorResponse),
        (status = 423, description = "Game paused", body = crate::traits::ErrorResponse),
        (status = 404, description = "Not found", body = crate::traits::ErrorResponse),
        (status = 429, description = "Too many instances", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "list_instances"))]
pub async fn list_instances(
    State(s): State<Arc<AppState>>,

    Extension(ext): Extension<AuthPrincipal>,
    Query(params): Query<GetInstanceRequest>,
) -> Result<Json<ListInstancesResponse>, WebError> {
    let debug = params.debug.unwrap_or_default();
    let operator = instance_operator(&ext, debug)?;
    let mut map: BTreeMap<String, String> = BTreeMap::new();

    match (params.user_id, params.team_id, params.game_id, debug) {
        (Some(user_id), None, None, _) => {
            if operator.id != user_id {
                return Err(WebError::Forbidden(json!("forbidden")));
            }
            map.insert("cds/user_id".to_owned(), format!("{}", user_id));
        }
        (_, Some(team_id), Some(game_id), false) => {
            let game = crate::util::loader::prepare_game(&s.db.conn, game_id).await?;
            crate::util::loader::ensure_game_not_paused(&game)?;
            let team =
                crate::util::loader::prepare_self_team(&s.db.conn, game_id, operator.id).await?;
            if team.id != team_id {
                return Err(WebError::Forbidden(json!("forbidden")));
            }
            map.insert("cds/team_id".to_owned(), format!("{}", team_id));
            map.insert("cds/game_id".to_owned(), format!("{}", game_id));
        }
        _ => {
            return Err(WebError::BadRequest(json!("bad_request")));
        }
    }

    if let Some(id) = params.id {
        cds_cluster::metadata::validate_id(&id)
            .map_err(|_| WebError::BadRequest(json!("invalid_instance_id")))?;
        map.insert("cds/instance_id".to_owned(), id);
    }

    if let Some(challenge_id) = params.challenge_id {
        map.insert("cds/challenge_id".to_owned(), format!("{}", challenge_id));
    }

    let labels = map
        .iter()
        .map(|(k, v)| format!("{}={}", k, v))
        .collect::<Vec<String>>()
        .join(",");

    let pods = s.cluster.get_pods_by_label(&labels).await?;
    let services = s.cluster.get_services_by_label(&labels).await?;
    let entry = instance_host(&s, &services).await?;
    let mut instances = project_instances(&pods, &services, entry.as_deref());
    instances.retain(|instance| (instance.mode == InstanceMode::Debug) == debug);

    Ok(Json(ListInstancesResponse { instances }))
}

#[derive(Clone, Debug, Serialize, Deserialize, utoipa::ToSchema)]
pub struct CreateInstanceRequest {
    pub challenge_id: i64,
    pub team_id: Option<i64>,
    pub game_id: Option<i64>,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct CreateInstanceResponse {
    pub instance_id: String,
}

/// Creates a challenge instance (async pod); returns the new instance id.
#[utoipa::path(
    post,
    path = "/",
    tag = "instance",
    request_body = CreateInstanceRequest,
    responses(
        (status = 201, description = "Instance created", body = CreateInstanceResponse),
        (status = 400, description = "Bad request", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Forbidden", body = crate::traits::ErrorResponse),
        (status = 423, description = "Game paused", body = crate::traits::ErrorResponse),
        (status = 404, description = "Not found", body = crate::traits::ErrorResponse),
        (status = 429, description = "Too many instances", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "create_instance"))]
pub async fn create_instance(
    State(s): State<Arc<AppState>>,

    Extension(ext): Extension<AuthPrincipal>,
    ReqJson(body): ReqJson<CreateInstanceRequest>,
) -> Result<(StatusCode, Json<CreateInstanceResponse>), WebError> {
    let operator = basic_operator(&ext)?;

    let challenge = crate::util::loader::prepare_challenge(&s.db.conn, body.challenge_id).await?;

    if let Some(game_id) = body.game_id {
        let game = crate::util::loader::prepare_game(&s.db.conn, game_id).await?;
        if !game.enabled {
            return Err(WebError::NotFound(json!("game_not_found")));
        }
        crate::util::loader::ensure_game_not_paused(&game)?;
        crate::util::loader::ensure_game_ongoing(&game, time::OffsetDateTime::now_utc())?;
    }

    if !cds_db::challenge::can_user_access(&s.db.conn, operator.id, challenge.id).await? {
        return Err(WebError::NotFound(json!("challenge_not_found")));
    }

    let _ = challenge
        .clone()
        .instance
        .ok_or(WebError::BadRequest(json!("challenge_instance_invalid")))?;

    if body.game_id.is_some() != body.team_id.is_some() {
        return Err(WebError::BadRequest(json!("invalid")));
    }

    if let (Some(game_id), Some(team_id)) = (body.game_id, body.team_id) {
        let _ = crate::util::loader::prepare_team(&s.db.conn, game_id, team_id).await?;
        let _ =
            crate::util::loader::prepare_game_challenge(&s.db.conn, game_id, challenge.id).await?;

        if !cds_db::team_user::contains_user(&s.db.conn, team_id, operator.id).await? {
            return Err(WebError::Forbidden(json!("team_not_found")));
        }

        let (_, member_count) = cds_db::team_user::find::<TeamUserView>(
            &s.db.conn,
            FindTeamUserOptions {
                team_id: Some(team_id),
                ..Default::default()
            },
        )
        .await?;

        let existing_pods = s
            .cluster
            .get_active_pods_by_label(
                &BTreeMap::from([
                    ("cds/game_id", format!("{}", game_id)),
                    ("cds/team_id", format!("{}", team_id)),
                ])
                .iter()
                .map(|(k, v)| format!("{}={}", k, v))
                .collect::<Vec<String>>()
                .join(","),
            )
            .await?;

        if existing_pods.len() as u64 >= member_count {
            return Err(WebError::TooManyRequests(json!("too_many_team_pods")));
        }
    } else {
        let existing_pods = s
            .cluster
            .get_active_pods_by_label(
                &BTreeMap::from([("cds/user_id", format!("{}", operator.id))])
                    .iter()
                    .map(|(k, v)| format!("{}={}", k, v))
                    .collect::<Vec<String>>()
                    .join(","),
            )
            .await?;

        if !existing_pods.is_empty() {
            return Err(WebError::TooManyRequests(json!("too_many_user_pods")));
        }
    }

    let (team, game) = match (body.team_id, body.game_id) {
        (Some(team_id), Some(game_id)) => (
            cds_db::team::find_by_id(&s.db.conn, team_id, game_id).await?,
            cds_db::game::find_by_id(&s.db.conn, game_id).await?,
        ),
        _ => (None, None),
    };

    let mode = if game.is_some() {
        cds_cluster::metadata::InstanceMode::Game
    } else {
        cds_cluster::metadata::InstanceMode::Practice
    };
    let traffic = cds_db::config::get(&s.db.conn).await?.cluster.traffic;
    let instance_id = s
        .cluster
        .create_challenge_instance(operator.id, team, game, challenge, mode, traffic)
        .await?;

    Ok((
        StatusCode::CREATED,
        Json(CreateInstanceResponse { instance_id }),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn player_and_debug_instances_enforce_their_own_permissions() {
        for (permission, player, debug) in [
            (Permission::Basic, true, false),
            (Permission::ManagementChallenge, false, true),
            (Permission::ManagementCluster, false, false),
            (Permission::ManagementConfig, false, false),
        ] {
            let principal = AuthPrincipal {
                operator: Some(UserAccountView {
                    id: 1,
                    name: String::new(),
                    username: String::new(),
                    banned: false,
                    permissions: vec![permission],
                    description: None,
                    hashed_password: String::new(),
                    avatar_hash: None,
                    created_at: time::OffsetDateTime::UNIX_EPOCH,
                    updated_at: time::OffsetDateTime::UNIX_EPOCH,
                }),
                ..Default::default()
            };
            assert_eq!(instance_operator(&principal, false).is_ok(), player);
            assert_eq!(instance_operator(&principal, true).is_ok(), debug);
        }
    }
}
