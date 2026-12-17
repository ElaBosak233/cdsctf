//! Read-only overview of the configured challenge cluster.

use std::sync::Arc;

use axum::{Json, extract::State};
use cds_cluster::overview::ClusterOverview;
use utoipa_axum::{
    router::{OpenApiRouter, UtoipaMethodRouterExt},
    routes,
};

use crate::traits::AppState;

pub fn router(state: Arc<AppState>) -> OpenApiRouter<Arc<AppState>> {
    OpenApiRouter::new().routes(routes!(get_cluster).with_state(state))
}

#[utoipa::path(
    get,
    path = "/",
    tag = "management-cluster",
    responses(
        (status = 200, description = "Cluster overview, including partial data when available", body = ClusterOverview),
        (status = 401, description = "Unauthorized", body = crate::traits::ErrorResponse),
        (status = 403, description = "Forbidden", body = crate::traits::ErrorResponse),
    )
)]
#[tracing::instrument(skip_all, fields(handler = "get_cluster"))]
async fn get_cluster(State(s): State<Arc<AppState>>) -> Json<ClusterOverview> {
    Json(s.cluster.overview().await)
}
