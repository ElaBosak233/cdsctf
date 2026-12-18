//! HTTP routing for `instance` — Axum router wiring and OpenAPI route
//! registration.

/// Defines the `instance_id` submodule (see sibling `*.rs` files).
mod instance_id;

use std::{
    collections::{BTreeMap, HashMap},
    sync::Arc,
};

use axum::{Json, extract::State, http::StatusCode, middleware::from_fn};
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::{
    extract::{Extension, Json as ReqJson, Query},
    middleware::auth::{require_management_challenge, require_management_cluster},
    traits::{AppState, AuthPrincipal, WebError},
    util::cluster::{Instance, instance_host, project_instances},
};

/// Paths are relative to `/management/instances`.
pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    // GET lists everyone's instances. POST creates a debug instance for the
    // requesting challenge manager only.
    let operations = OpenApiRouter::new()
        .routes(routes!(list_instances).with_state(state.clone()))
        .nest("/{instance_id}", instance_id::router(state.clone()))
        .route_layer(from_fn(require_management_cluster));
    let debug = OpenApiRouter::new()
        .routes(routes!(create_debug_instance).with_state(state))
        .route_layer(from_fn(require_management_challenge));
    operations.merge(debug)
}

#[derive(Clone, Debug, Serialize, Deserialize, utoipa::ToSchema, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
pub struct GetInstanceRequest {
    pub id: Option<String>,
    pub user_id: Option<i64>,
    pub team_id: Option<i64>,
    pub game_id: Option<i64>,
    pub challenge_id: Option<i64>,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct ListInstancesResponse {
    pub instances: Vec<AdminInstance>,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct AdminInstance {
    #[serde(flatten)]
    pub instance: Instance,
    pub node_name: Option<String>,
    pub user_name: Option<String>,
    pub user_avatar_hash: Option<String>,
    pub team_name: Option<String>,
    pub team_avatar_hash: Option<String>,
    pub challenge_title: Option<String>,
    pub challenge_category: Option<i32>,
}

struct InstanceNames {
    users: HashMap<i64, (String, Option<String>)>,
    teams: HashMap<i64, (String, Option<String>)>,
    challenges: HashMap<i64, (String, i32)>,
}

impl AdminInstance {
    fn new(instance: Instance, node_name: Option<String>, names: &InstanceNames) -> Self {
        let (user_name, user_avatar) = names.users.get(&instance.user_id).cloned().unzip();
        let (team_name, team_avatar) = names.teams.get(&instance.team_id).cloned().unzip();
        let (challenge_title, challenge_category) = names
            .challenges
            .get(&instance.challenge_id)
            .cloned()
            .unzip();
        Self {
            instance,
            node_name,
            user_name,
            user_avatar_hash: user_avatar.flatten(),
            team_name,
            team_avatar_hash: team_avatar.flatten(),
            challenge_title,
            challenge_category,
        }
    }
}

/// Lists instances matching label filters (admin).
#[utoipa::path(
    get,
    path = "/",
    tag = "management-instance",
    params(GetInstanceRequest),
    responses(
        (status = 200, description = "Matching instances", body = ListInstancesResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Cluster management permission required", body = crate::traits::ErrorResponse),
        (status = 404, description = "Not found", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "list_instances"))]
pub async fn list_instances(
    State(s): State<Arc<AppState>>,

    Query(params): Query<GetInstanceRequest>,
) -> Result<Json<ListInstancesResponse>, WebError> {
    let mut map: BTreeMap<String, String> = BTreeMap::new();

    if let Some(id) = params.id {
        cds_cluster::metadata::validate_id(&id)
            .map_err(|_| WebError::BadRequest(json!("invalid_instance_id")))?;
        map.insert("cds/instance_id".to_owned(), id);
    }

    if let Some(user_id) = params.user_id {
        map.insert("cds/user_id".to_owned(), format!("{}", user_id));
    }

    if let Some(team_id) = params.team_id {
        map.insert("cds/team_id".to_owned(), format!("{}", team_id));
    }

    if let Some(game_id) = params.game_id {
        map.insert("cds/game_id".to_owned(), format!("{}", game_id));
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
    let instances = project_instances(&pods, &services, entry.as_deref());
    let nodes = pods
        .iter()
        .filter_map(|pod| {
            let id = pod
                .metadata
                .labels
                .as_ref()?
                .get(cds_cluster::metadata::INSTANCE_ID)?;
            Some((id, pod.spec.as_ref()?.node_name.as_ref()?))
        })
        .collect::<HashMap<_, _>>();
    let conn = &s.db.conn;
    let names = InstanceNames {
        users: cds_db::user::find_display_by_ids(conn, instances.iter().map(|i| i.user_id)).await?,
        teams: cds_db::team::find_display_by_ids(
            conn,
            instances.iter().map(|i| i.team_id).filter(|id| *id != 0),
        )
        .await?,
        challenges: cds_db::challenge::find_display_by_ids(
            conn,
            instances.iter().map(|i| i.challenge_id),
        )
        .await?,
    };
    let instances = instances
        .into_iter()
        .map(|instance| {
            let node_name = nodes.get(&instance.id).copied().cloned();
            AdminInstance::new(instance, node_name, &names)
        })
        .collect();

    Ok(Json(ListInstancesResponse { instances }))
}

#[derive(Clone, Debug, Serialize, Deserialize, utoipa::ToSchema)]
pub struct CreateDebugInstanceRequest {
    pub challenge_id: i64,
}

#[derive(Clone, Debug, Serialize, utoipa::ToSchema)]
pub struct CreateDebugInstanceResponse {
    pub instance_id: String,
}

/// Creates a debug challenge instance for the current admin user.
#[utoipa::path(
    post,
    path = "/",
    tag = "management-instance",
    request_body = CreateDebugInstanceRequest,
    responses(
        (status = 201, description = "Debug instance created", body = CreateDebugInstanceResponse),
        (status = 400, description = "Bad request", body = crate::traits::ErrorResponse),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Challenge management permission required", body = crate::traits::ErrorResponse),
        (status = 429, description = "Too many instances", body = crate::traits::ErrorResponse),
        (status = 500, description = "Server error", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "create_debug_instance"))]
pub async fn create_debug_instance(
    State(s): State<Arc<AppState>>,

    Extension(ext): Extension<AuthPrincipal>,
    ReqJson(body): ReqJson<CreateDebugInstanceRequest>,
) -> Result<(StatusCode, Json<CreateDebugInstanceResponse>), WebError> {
    let operator = ext
        .operator
        .ok_or(WebError::Unauthorized(json!("unauthorized")))?;

    let challenge = crate::util::loader::prepare_challenge(&s.db.conn, body.challenge_id).await?;

    let _ = challenge
        .clone()
        .instance
        .ok_or(WebError::BadRequest(json!("challenge_instance_invalid")))?;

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

    let traffic = cds_db::config::get(&s.db.conn).await?.cluster.traffic;
    let instance_id = s
        .cluster
        .create_challenge_instance(
            operator.id,
            None,
            None,
            challenge,
            cds_cluster::metadata::InstanceMode::Debug,
            traffic,
        )
        .await?;

    Ok((
        StatusCode::CREATED,
        Json(CreateDebugInstanceResponse { instance_id }),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn admin_metadata_uses_the_matching_owner_and_handles_missing_records() {
        let pod = serde_json::from_value(json!({
            "metadata": {
                "creationTimestamp": "2026-01-01T00:00:00Z",
                "labels": {
                    "cds/app": "challenges", "cds/instance_id": "test",
                    "cds/user_id": "1", "cds/team_id": "2",
                    "cds/game_id": "3", "cds/challenge_id": "4"
                },
                "annotations": {"cds/duration": "1800", "cds/renew": "0"}
            }
        }))
        .unwrap();
        let instance = Instance::from_pod(&pod, None, None, 0).unwrap();
        let mut names = InstanceNames {
            users: HashMap::from([(1, ("Alice".into(), Some("user-hash".into())))]),
            teams: HashMap::from([(2, ("Team".into(), Some("team-hash".into())))]),
            challenges: HashMap::from([(4, ("Puzzle".into(), 0))]),
        };
        let row = json!(AdminInstance::new(instance.clone(), None, &names));
        assert_eq!(row["id"], "test");
        assert_eq!(row["user_name"], "Alice");
        assert_eq!(row["user_avatar_hash"], "user-hash");
        assert_eq!(row["team_name"], "Team");
        assert_eq!(row["team_avatar_hash"], "team-hash");
        assert_eq!(row["challenge_title"], "Puzzle");
        assert_eq!(row["challenge_category"], 0);

        names.teams.clear();
        names.challenges.clear();
        names.users.insert(1, ("Alice".into(), None));
        let row = AdminInstance::new(instance, None, &names);
        assert_eq!(row.user_name.as_deref(), Some("Alice"));
        assert!(row.user_avatar_hash.is_none());
        assert!(row.team_name.is_none() && row.team_avatar_hash.is_none());
        assert!(row.challenge_title.is_none() && row.challenge_category.is_none());
    }
}
