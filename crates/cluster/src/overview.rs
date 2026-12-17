//! Read-only, best-effort Kubernetes inventory for administrators.

use std::{
    collections::{BTreeMap, BTreeSet},
    time::Duration,
};

use k8s_openapi::api::core::v1::{Node, Pod};
use kube::{Api, Client, api::ListParams};
use serde::Serialize;
use tokio::time::timeout;

use crate::{
    Cluster,
    metadata::InstanceIdentity,
    status::{InstanceState, observe_instance},
};

const READ_TIMEOUT: Duration = Duration::from_secs(3);

#[derive(Debug, Serialize, utoipa::ToSchema)]
pub struct ClusterOverview {
    namespace: String,
    /// At least one Kubernetes read succeeded.
    connected: bool,
    version: Option<String>,
    nodes_status: NodesStatus,
    /// If node listing failed, only nodes observed on active pods are known.
    nodes: Vec<ClusterNode>,
    /// Unavailable when the managed pod list could not be read.
    instances: Option<InstanceCounts>,
}

#[derive(Debug, PartialEq, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
enum NodesStatus {
    Available,
    Forbidden,
    Unavailable,
}

#[derive(Debug, Default, Serialize, utoipa::ToSchema)]
struct ClusterNode {
    name: String,
    roles: Vec<String>,
    ready: Option<bool>,
    architecture: Option<String>,
    os_image: Option<String>,
    container_runtime: Option<String>,
    kubelet_version: Option<String>,
    /// Kubernetes quantities from status.allocatable, not current usage.
    allocatable_cpu: Option<String>,
    allocatable_memory: Option<String>,
    active: Option<usize>,
    /// Active instances in unhealthy or unknown state.
    abnormal: Option<usize>,
}

#[derive(Debug, Default, Serialize, utoipa::ToSchema)]
struct InstanceCounts {
    /// Instances still occupying a slot, including unscheduled pods.
    active: usize,
    unscheduled: usize,
    starting: usize,
    running: usize,
    unhealthy: usize,
    stopping: usize,
    unknown: usize,
    failed: usize,
    succeeded: usize,
}

impl Cluster {
    pub async fn overview(&self) -> ClusterOverview {
        // Keep the optional cluster-wide permission independent of namespaced
        // pod access. Each request can time out without losing the other data.
        let (version, nodes, pods) = tokio::join!(
            timeout(READ_TIMEOUT, self.client.apiserver_version()),
            read_nodes(&self.client),
            timeout(READ_TIMEOUT, self.get_pods_list()),
        );
        let version = version
            .ok()
            .and_then(Result::ok)
            .map(|info| info.git_version);
        let pods = pods.ok().and_then(Result::ok);
        ClusterOverview::project(self.namespace.clone(), version, nodes, pods)
    }
}

async fn read_nodes(client: &Client) -> Result<Vec<Node>, NodesStatus> {
    let api = Api::<Node>::all(client.clone());
    match timeout(READ_TIMEOUT, api.list(&ListParams::default())).await {
        Ok(Ok(nodes)) => Ok(nodes.items),
        Ok(Err(kube::Error::Api(error))) if error.code == 403 => Err(NodesStatus::Forbidden),
        _ => Err(NodesStatus::Unavailable),
    }
}

impl ClusterOverview {
    fn project(
        namespace: String,
        version: Option<String>,
        nodes: Result<Vec<Node>, NodesStatus>,
        pods: Option<Vec<Pod>>,
    ) -> Self {
        let connected = version.is_some() || nodes.is_ok() || pods.is_some();
        let (nodes_status, nodes) = match nodes {
            Ok(nodes) => (NodesStatus::Available, nodes),
            Err(status) => (status, Vec::new()),
        };
        let mut inventory = BTreeMap::new();
        for mut node in nodes {
            if let Some(name) = node.metadata.name.take() {
                inventory.insert(name.clone(), ClusterNode::from_node(name, node));
            }
        }
        let instances = pods.map(|pods| count_instances(&pods, &mut inventory));
        Self {
            namespace,
            connected,
            version,
            nodes_status,
            nodes: inventory.into_values().collect(),
            instances,
        }
    }
}

impl ClusterNode {
    fn from_node(name: String, node: Node) -> Self {
        let mut roles = BTreeSet::new();
        for (label, value) in node.metadata.labels.unwrap_or_default() {
            if let Some(role) = label.strip_prefix("node-role.kubernetes.io/") {
                roles.insert(role.to_owned());
            } else if label == "kubernetes.io/role" && !value.is_empty() {
                roles.insert(value);
            }
        }
        let status = node.status.unwrap_or_default();
        let info = status.node_info.as_ref();
        let ready = status
            .conditions
            .unwrap_or_default()
            .into_iter()
            .find(|c| c.type_ == "Ready")
            .and_then(|c| match c.status.as_str() {
                "True" => Some(true),
                "False" => Some(false),
                _ => None,
            });
        let allocatable = status.allocatable.unwrap_or_default();
        Self {
            name,
            roles: roles.into_iter().collect(),
            ready,
            architecture: info.map(|i| i.architecture.clone()),
            os_image: info.map(|i| i.os_image.clone()),
            container_runtime: info.map(|i| i.container_runtime_version.clone()),
            kubelet_version: info.map(|i| i.kubelet_version.clone()),
            allocatable_cpu: allocatable.get("cpu").map(|q| q.0.clone()),
            allocatable_memory: allocatable.get("memory").map(|q| q.0.clone()),
            ..Default::default()
        }
    }
}

fn count_instances(pods: &[Pod], nodes: &mut BTreeMap<String, ClusterNode>) -> InstanceCounts {
    let mut counts = InstanceCounts::default();
    for pod in pods {
        let (observation, lifecycle) = observe_instance(pod);
        if lifecycle.is_err()
            && (InstanceIdentity::parse(&pod.metadata).is_err()
                || pod.metadata.creation_timestamp.is_none())
        {
            continue;
        }
        let state = observation.state;
        match state {
            InstanceState::Starting => counts.starting += 1,
            InstanceState::Running => counts.running += 1,
            InstanceState::Unhealthy => counts.unhealthy += 1,
            InstanceState::Stopping => counts.stopping += 1,
            InstanceState::Unknown => counts.unknown += 1,
            InstanceState::Failed => counts.failed += 1,
            InstanceState::Succeeded => counts.succeeded += 1,
        }
        if !state.counts_toward_quota() {
            continue;
        }
        counts.active += 1;
        let Some(name) = pod
            .spec
            .as_ref()
            .and_then(|spec| spec.node_name.as_ref())
            .filter(|n| !n.is_empty())
        else {
            counts.unscheduled += 1;
            continue;
        };
        let node = nodes.entry(name.clone()).or_insert_with(|| ClusterNode {
            name: name.clone(),
            ..Default::default()
        });
        *node.active.get_or_insert(0) += 1;
        if matches!(state, InstanceState::Unhealthy | InstanceState::Unknown) {
            *node.abnormal.get_or_insert(0) += 1;
        }
    }
    // Only a successful pod list can establish a count of zero.
    for node in nodes.values_mut() {
        node.active.get_or_insert(0);
        node.abnormal.get_or_insert(0);
    }
    counts
}

#[cfg(test)]
mod tests {
    use axum::{Json, Router, http::StatusCode};
    use serde_json::json;

    use super::*;

    fn pod(node: Option<&str>, phase: &str) -> Pod {
        let mut pod: Pod = serde_json::from_value(json!({
            "spec": {"containers": [{"name": "app"}], "nodeName": node},
            "status": {"phase": phase}
        }))
        .unwrap();
        pod.metadata = crate::metadata::tests::pod().metadata;
        pod
    }

    #[test]
    fn invalid_lifecycle_counts_as_unknown_but_anonymous_pods_are_excluded() {
        let mut invalid = pod(Some("a"), "Pending");
        invalid.metadata.annotations = None;
        let mut anonymous = invalid.clone();
        anonymous.metadata.labels = None;
        let mut nodes = BTreeMap::new();
        let counts = count_instances(&[invalid, anonymous], &mut nodes);
        assert_eq!((counts.active, counts.unknown), (1, 1));
        assert_eq!(nodes["a"].abnormal, Some(1));
    }

    #[test]
    fn inventory_includes_idle_nodes_and_distinguishes_unknown_from_zero() {
        let node: Node = serde_json::from_value(json!({
            "metadata": {"name": "node-1", "labels": {
                "node-role.kubernetes.io/control-plane": "",
                "kubernetes.io/role": "control-plane",
                "node-role.kubernetes.io/worker": "true",
                "private": "omitted"
            }},
            "status": {
                "conditions": [{"type": "Ready", "status": "False"}],
                "nodeInfo": {"architecture": "arm64", "osImage": "Linux", "containerRuntimeVersion": "containerd://2", "kubeletVersion": "v1.35"},
                "allocatable": {"cpu": "3700m", "memory": "100000Ki"},
                "capacity": {"cpu": "4"}
            }
        })).unwrap();
        let snapshot =
            ClusterOverview::project("ctf".into(), None, Ok(vec![node.clone()]), Some(vec![]));
        let row = &snapshot.nodes[0];
        assert!(snapshot.connected);
        assert_eq!(snapshot.nodes_status, NodesStatus::Available);
        assert_eq!(row.roles, ["control-plane", "worker"]);
        assert_eq!(row.ready, Some(false));
        assert_eq!(row.architecture.as_deref(), Some("arm64"));
        assert_eq!(row.allocatable_cpu.as_deref(), Some("3700m"));
        assert_eq!(row.allocatable_memory.as_deref(), Some("100000Ki"));
        assert_eq!((row.active, row.abnormal), (Some(0), Some(0)));
        assert!(
            !serde_json::to_string(&snapshot)
                .unwrap()
                .contains("omitted")
        );

        let partial = ClusterOverview::project("ctf".into(), None, Ok(vec![node]), None);
        assert!(partial.instances.is_none());
        assert_eq!(partial.nodes[0].active, None);
        assert_eq!(partial.nodes[0].abnormal, None);
    }

    #[tokio::test]
    async fn forbidden_nodes_preserves_active_distribution_without_leaking_api_errors() {
        let app = Router::new().fallback(async || {
            (
                StatusCode::FORBIDDEN,
                Json(json!({
                    "apiVersion": "v1", "kind": "Status", "status": "Failure",
                    "code": 403, "reason": "Forbidden", "message": "sensitive detail"
                })),
            )
        });
        let nodes = read_nodes(&Client::new(app, "ctf")).await;
        let mut unhealthy = pod(Some("a"), "Pending");
        unhealthy.status = Some(
            serde_json::from_value(json!({
                "phase":"Pending", "containerStatuses": [
                    {"name":"app","state":{"waiting":{"reason":"ImagePullBackOff"}}}
                ]
            }))
            .unwrap(),
        );
        let pods = vec![
            pod(Some("a"), "Pending"),
            unhealthy,
            pod(Some("b"), "Unknown"),
            pod(None, "Pending"),
            pod(Some("a"), "Failed"),
            pod(Some("c"), "Succeeded"),
        ];
        let snapshot = ClusterOverview::project("ctf".into(), None, nodes, Some(pods));
        assert!(snapshot.connected);
        assert_eq!(snapshot.nodes_status, NodesStatus::Forbidden);
        assert_eq!(snapshot.nodes.len(), 2);
        assert_eq!(snapshot.nodes[0].name, "a");
        assert!(snapshot.nodes[0].roles.is_empty());
        assert_eq!(snapshot.nodes[0].ready, None);
        assert_eq!(snapshot.nodes[0].active, Some(2));
        assert_eq!(snapshot.nodes[0].abnormal, Some(1));
        assert_eq!(snapshot.nodes[1].abnormal, Some(1));
        assert!(
            !serde_json::to_string(&snapshot)
                .unwrap()
                .contains("sensitive detail")
        );
        let counts = snapshot.instances.unwrap();
        assert_eq!(counts.active, 4);
        assert_eq!(counts.unscheduled, 1);
        assert_eq!(
            (counts.starting, counts.unknown, counts.unhealthy),
            (2, 1, 1)
        );
        assert_eq!((counts.failed, counts.succeeded), (1, 1));
    }

    #[test]
    fn connection_is_unavailable_only_when_all_reads_fail() {
        let snapshot =
            ClusterOverview::project("ctf".into(), None, Err(NodesStatus::Unavailable), None);
        assert!(!snapshot.connected);
        assert!(snapshot.nodes.is_empty());
        assert!(snapshot.instances.is_none());
        let partial = ClusterOverview::project(
            "ctf".into(),
            Some("v1.36".into()),
            Err(NodesStatus::Unavailable),
            None,
        );
        assert!(partial.connected);
        assert_eq!(partial.version.as_deref(), Some("v1.36"));
    }
}
