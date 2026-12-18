//! Challenge egress policies. All challenge pods match the deny-all baseline.
//! Kubernetes adds the second policy's grants only to internet-enabled pods.

use std::{collections::BTreeSet, net::IpAddr, time::Duration};

use anyhow::{Context, Result, bail, ensure};
use cds_db::config::cluster::{Config, NetworkConfig};
use ipnet::IpNet;
use k8s_openapi::{
    api::{
        core::v1::{Node, Pod, Service},
        discovery::v1::EndpointSlice,
        networking::v1::{
            IPBlock, NetworkPolicy, NetworkPolicyEgressRule, NetworkPolicyPeer, NetworkPolicyPort,
            NetworkPolicySpec, ServiceCIDR,
        },
    },
    apimachinery::pkg::{
        apis::meta::v1::{LabelSelector, ObjectMeta},
        util::intstr::IntOrString,
    },
};
use kube::{
    Api, Client,
    api::ListParams,
    core::{Expression, Selector, SelectorExt},
};
use serde_json::Value;

use crate::metadata::{
    APP, CHALLENGE_ID, GAME_ID, INSTANCE_ID, InstanceIdentity, InstanceMode, MANAGED_SELECTOR,
    TEAM_ID, USER_ID,
};

const BASELINE: &str = "cds-internet-restricted";
const ALLOWED: &str = "cds-internet-allowed";
const MARKER: &str = "cds/egress-policy";

// Private, shared, loopback, link-local (including cloud metadata), special
// use, documentation, benchmarking, multicast and reserved address space.
// Azure's platform virtual IP is outside the link-local metadata range.
pub(super) const FIXED: &[&str] = &[
    "0.0.0.0/8",
    "10.0.0.0/8",
    "100.64.0.0/10",
    "127.0.0.0/8",
    "168.63.129.16/32",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.0.0.0/24",
    "192.0.2.0/24",
    "192.88.99.0/24",
    "192.168.0.0/16",
    "198.18.0.0/15",
    "198.51.100.0/24",
    "203.0.113.0/24",
    "224.0.0.0/4",
    "240.0.0.0/4",
    // Includes loopback, IPv4-mapped addresses and translation prefixes.
    "::/64",
    "64:ff9b::/96",
    "64:ff9b:1::/48",
    "100::/64",
    "100:0:0:1::/64",
    "2001::/23",
    "2001:db8::/32",
    "2002::/16",
    "3fff::/20",
    "5f00::/16",
    "fc00::/7",
    "fe80::/10",
    "fec0::/10",
    "ff00::/8",
];

pub(super) struct Snapshot {
    pub(super) fixed: Vec<String>,
    pub(super) discovered: Vec<String>,
    pub(super) conflicts: Vec<String>,
    pub(super) baseline_synced: bool,
    pub(super) allowed_synced: bool,
    pub(super) ipv4_ready: bool,
    pub(super) ipv6_ready: bool,
}

fn parse_cidr(raw: &str) -> Result<IpNet> {
    let net = raw.trim().parse::<IpNet>().context("invalid CIDR")?;
    ensure!(
        net.addr() == net.addr().to_canonical(),
        "IPv4-mapped addresses must use IPv4 CIDRs"
    );
    Ok(net)
}

fn cidr(raw: &str) -> Result<IpNet> {
    Ok(parse_cidr(raw)?.trunc())
}

pub(super) fn normalize(cidrs: &[String]) -> Result<Vec<String>> {
    let nets = cidrs.iter().map(|s| cidr(s)).collect::<Result<Vec<_>>>()?;
    Ok(IpNet::aggregate(&nets)
        .iter()
        .map(ToString::to_string)
        .collect())
}

fn builtin_ranges() -> Result<Vec<IpNet>> {
    FIXED.iter().map(|raw| cidr(raw)).collect()
}

// Unlike exclusions, rounding a grant down to the network address may expose
// more hosts than intended. Adjacent built-ins must also remain independent.
fn exceptions(cidrs: &[String], fixed: &[IpNet]) -> Result<BTreeSet<IpNet>> {
    ensure!(cidrs.len() <= 256, "too many built-in exceptions");
    cidrs
        .iter()
        .map(|raw| {
            let net = parse_cidr(raw)?;
            ensure!(net == net.trunc(), "exception contains host bits");
            ensure!(
                fixed.iter().any(|base| base.contains(&net)),
                "exception outside built-in ranges"
            );
            Ok(net)
        })
        .collect()
}

pub(super) fn normalize_exceptions(cidrs: &[String]) -> Result<Vec<String>> {
    Ok(exceptions(cidrs, &builtin_ranges()?)?
        .iter()
        .map(ToString::to_string)
        .collect())
}

fn selector(labels: &[(&str, &str)]) -> LabelSelector {
    LabelSelector {
        match_labels: Some(
            labels
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect(),
        ),
        ..Default::default()
    }
}

fn baseline() -> NetworkPolicySpec {
    NetworkPolicySpec {
        pod_selector: Some(selector(&[(APP, "challenges")])),
        policy_types: Some(vec!["Egress".into()]),
        ..Default::default()
    }
}

fn tcp_udp(port: Option<i32>) -> Vec<NetworkPolicyPort> {
    ["TCP", "UDP"]
        .map(|protocol| NetworkPolicyPort {
            protocol: Some(protocol.into()),
            port: port.map(IntOrString::Int),
            end_port: None,
        })
        .into()
}

fn dns() -> NetworkPolicyEgressRule {
    NetworkPolicyEgressRule {
        to: Some(vec![NetworkPolicyPeer {
            namespace_selector: Some(selector(&[("kubernetes.io/metadata.name", "kube-system")])),
            pod_selector: Some(selector(&[("k8s-app", "kube-dns")])),
            ..Default::default()
        }]),
        ports: Some(tcp_udp(Some(53))),
    }
}

// A peer covered by a larger exclusion must disappear entirely. Kubernetes
// only accepts strict subnets of the peer's CIDR in its except list.
fn block(net: IpNet, exclusions: &[IpNet]) -> Option<NetworkPolicyPeer> {
    let mut except = Vec::new();
    for excluded in exclusions {
        if excluded.contains(&net) {
            return None;
        }
        if net.contains(excluded) {
            except.push(excluded.to_string());
        }
    }
    if net.prefix_len() == 0 && except.is_empty() {
        return None;
    }
    Some(NetworkPolicyPeer {
        ip_block: Some(IPBlock {
            cidr: net.to_string(),
            except: (!except.is_empty()).then_some(except),
        }),
        ..Default::default()
    })
}

fn destinations(
    network: &NetworkConfig,
    discovered: &BTreeSet<IpNet>,
) -> Result<[Vec<NetworkPolicyPeer>; 2]> {
    let mut fixed = builtin_ranges()?;
    let grants = exceptions(&network.builtin_exceptions, &fixed)?;
    let mut protected = network
        .excluded_cidrs
        .iter()
        .map(|raw| cidr(raw))
        .collect::<Result<Vec<_>>>()?;
    protected.extend(discovered);
    // Drop whole-range exceptions from the main rule. A smaller exception
    // becomes its own peer, subject to all discovered and custom exclusions.
    fixed.retain(|net| !grants.contains(net));
    // Prefixes are sorted by address then prefix length. A nested grant
    // is already covered by the last retained prefix.
    let mut partial: Vec<IpNet> = Vec::new();
    for net in grants {
        if fixed.iter().any(|base| base.contains(&net))
            && partial
                .last()
                .is_none_or(|previous| !previous.contains(&net))
        {
            partial.push(net);
        }
    }
    fixed.extend(&protected);
    let excluded = IpNet::aggregate(&fixed);
    let protected = IpNet::aggregate(&protected);
    Ok([cidr("0.0.0.0/0")?, cidr("::/0")?].map(|all| {
        block(all, &excluded)
            .into_iter()
            .chain(
                partial
                    .iter()
                    .filter(|net| all.contains(*net))
                    .filter_map(|net| block(*net, &protected)),
            )
            .collect()
    }))
}

fn allowed(dns_enabled: bool, families: [Vec<NetworkPolicyPeer>; 2]) -> NetworkPolicySpec {
    let mut rules = Vec::new();
    if dns_enabled {
        rules.push(dns());
    }
    for peers in families {
        if !peers.is_empty() {
            rules.push(NetworkPolicyEgressRule {
                to: Some(peers),
                ports: Some(tcp_udp(None)),
            });
        }
    }
    NetworkPolicySpec {
        pod_selector: Some(selector(&[(APP, "challenges"), ("cds/internet", "true")])),
        policy_types: Some(vec!["Egress".into()]),
        egress: (!rules.is_empty()).then_some(rules),
        ..Default::default()
    }
}

// All lists in a NetworkPolicy spec are sets of alternatives or requirements.
// Keep empty selectors and rules (they can match everything), but ignore list
// order, empty lists, and the API's implicit TCP protocol default.
fn canonical(spec: &NetworkPolicySpec) -> Result<Value> {
    fn visit(value: &mut Value) {
        match value {
            Value::Array(values) => {
                for item in values.iter_mut() {
                    visit(item);
                }
                values.sort_by_cached_key(Value::to_string);
                values.dedup();
            }
            Value::Object(fields) => {
                if let Some(Value::Array(except)) = fields.get_mut("except")
                    && let Ok(parsed) = except
                        .iter()
                        .map(|net| cidr(net.as_str().unwrap_or_default()))
                        .collect::<Result<Vec<_>>>()
                {
                    *except = IpNet::aggregate(&parsed)
                        .iter()
                        .map(|net| Value::String(net.to_string()))
                        .collect();
                }
                if let Some(Value::Array(ports)) = fields.get_mut("ports") {
                    for port in ports {
                        if port.get("protocol").is_none() {
                            port["protocol"] = "TCP".into();
                        }
                    }
                }
                fields.retain(|key, v| {
                    visit(v);
                    !v.as_array().is_some_and(Vec::is_empty)
                        && !(key == "matchLabels" && v.as_object().is_some_and(|m| m.is_empty()))
                });
            }
            _ => {}
        }
    }
    let mut value = serde_json::to_value(spec)?;
    visit(&mut value);
    Ok(value)
}

fn egress_selector(policy: NetworkPolicy) -> Option<LabelSelector> {
    let spec = policy.spec?;
    if spec.egress.as_ref().is_none_or(Vec::is_empty)
        || spec
            .policy_types
            .as_ref()
            .is_some_and(|types| !types.is_empty() && !types.iter().any(|t| t == "Egress"))
    {
        return None;
    }
    Some(spec.pod_selector.unwrap_or_default())
}

// Use the creation path's labels, including the game-only team and game IDs.
// The exact IDs of future instances are unknown, but a positive ID constraint
// still requires the label to exist. Real pods are checked separately.
fn selects_template(labels: LabelSelector) -> bool {
    let dynamic = |key: &str| {
        matches!(
            key,
            INSTANCE_ID | USER_ID | TEAM_ID | GAME_ID | CHALLENGE_ID
        )
    };
    let selector: Selector = Selector::try_from(labels)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|expr| match expr {
            Expression::Equal(key, _) | Expression::In(key, _) if dynamic(&key) => {
                Some(Expression::Exists(key))
            }
            Expression::NotEqual(key, _) | Expression::NotIn(key, _) if dynamic(&key) => None,
            other => Some(other),
        })
        .collect();
    [
        InstanceMode::Practice,
        InstanceMode::Game,
        InstanceMode::Debug,
    ]
    .into_iter()
    .any(|mode| {
        let game_id = (mode == InstanceMode::Game).then_some(1);
        let instance = InstanceIdentity {
            id: "sample".into(),
            creator_user_id: 1,
            challenge_id: 1,
            team_id: game_id,
            game_id,
            mode,
        };
        [true, false].into_iter().any(|internet| {
            instance
                .labels(internet)
                .is_ok_and(|labels| selector.matches(&labels))
        })
    })
}

#[derive(Default)]
struct Discovery {
    networks: BTreeSet<IpNet>,
    conflicts: BTreeSet<String>,
}

fn address(raw: &str) -> Result<IpNet> {
    let ip = raw.parse::<IpAddr>()?.to_canonical();
    ensure!(!ip.is_unspecified(), "unspecified address");
    Ok(ip.into())
}

impl Discovery {
    // Narrow each family independently. Every node needs both its Pod range
    // and its host IP protected before granting that family.
    fn read_nodes(&mut self, nodes: Vec<Node>) -> Result<(bool, bool)> {
        ensure!(!nodes.is_empty(), "no nodes");
        let (mut v4, mut v6) = (true, true);
        for node in nodes {
            ensure!(node.metadata.name.is_some(), "missing node name");
            let spec = node.spec.context("missing node spec")?;
            let status = node.status.context("missing node status")?;
            let pods: BTreeSet<_> = spec
                .pod_cidr
                .iter()
                .chain(spec.pod_cidrs.iter().flatten())
                .map(|raw| cidr(raw))
                .collect::<Result<_>>()?;
            let ips: BTreeSet<_> = status
                .addresses
                .iter()
                .flatten()
                .filter(|a| matches!(a.type_.as_str(), "InternalIP" | "ExternalIP"))
                .map(|a| address(&a.address))
                .collect::<Result<_>>()?;
            ensure!(!pods.is_empty() && !ips.is_empty(), "missing node network");
            for ranges in [&pods, &ips] {
                v4 &= ranges.iter().any(|n| n.addr().is_ipv4());
                v6 &= ranges.iter().any(|n| n.addr().is_ipv6());
                self.networks.extend(ranges);
            }
        }
        Ok((v4, v6))
    }

    fn read_services(&mut self, services: Vec<ServiceCIDR>) -> Result<(bool, bool)> {
        ensure!(!services.is_empty(), "no service CIDRs");
        let (mut v4, mut v6) = (false, false);
        for service in services {
            let cidrs = service
                .spec
                .and_then(|s| s.cidrs)
                .context("missing service CIDRs")?;
            ensure!(!cidrs.is_empty(), "empty service CIDRs");
            for raw in cidrs {
                let net = cidr(&raw)?;
                v4 |= net.addr().is_ipv4();
                v6 |= net.addr().is_ipv6();
                self.networks.insert(net);
            }
        }
        Ok((v4, v6))
    }

    fn read_api_server(&mut self, service: Service, endpoints: Vec<EndpointSlice>) -> Result<()> {
        let spec = service.spec.context("missing API Service")?;
        let mut ips = spec
            .cluster_ip
            .iter()
            .chain(spec.cluster_ips.iter().flatten())
            .peekable();
        ensure!(ips.peek().is_some(), "missing API Service address");
        for raw in ips {
            self.networks.insert(address(raw)?);
        }
        // Include every backend, even if not currently Ready. The service IP
        // alone doesn't cover traffic after destination NAT.
        let mut backends = endpoints
            .into_iter()
            .flat_map(|slice| slice.endpoints.into_iter().flatten())
            .flat_map(|endpoint| endpoint.addresses)
            .peekable();
        ensure!(backends.peek().is_some(), "missing API endpoints");
        for raw in backends {
            self.networks.insert(address(&raw)?);
        }
        Ok(())
    }

    fn record<T: Default>(&mut self, result: Option<T>, code: &str) -> T {
        result.unwrap_or_else(|| {
            self.conflicts.insert(format!("discovery:{code}"));
            T::default()
        })
    }
}

async fn resolve(entry: Option<&str>) -> Option<BTreeSet<IpNet>> {
    let Some(host) = entry else {
        return Some(BTreeSet::new());
    };
    let host = host
        .strip_prefix('[')
        .and_then(|host| host.strip_suffix(']'))
        .unwrap_or(host);
    if let Ok(ip) = host.parse::<IpAddr>() {
        let ip = ip.to_canonical();
        return (!ip.is_unspecified()).then(|| BTreeSet::from([ip.into()]));
    }
    if host.is_empty() {
        return None;
    }
    let mut addrs = BTreeSet::new();
    for addr in tokio::net::lookup_host((host, 0)).await.ok()? {
        let ip = addr.ip().to_canonical();
        if ip.is_unspecified() {
            return None;
        }
        addrs.insert(ip.into());
    }
    (!addrs.is_empty()).then_some(addrs)
}

async fn read<T>(future: impl Future<Output = kube::Result<T>>) -> Option<T> {
    tokio::time::timeout(Duration::from_secs(3), future)
        .await
        .ok()?
        .ok()
}

async fn discover(
    client: &Client,
    policies: &Api<NetworkPolicy>,
    namespace: &str,
    config: &Config,
    api_host: Option<&str>,
) -> (Discovery, bool, bool) {
    let nodes = Api::<Node>::all(client.clone());
    let ranges = Api::<ServiceCIDR>::all(client.clone());
    let services = Api::<Service>::namespaced(client.clone(), "default");
    let endpoints = Api::<EndpointSlice>::namespaced(client.clone(), "default");
    let params = ListParams::default();
    let api_endpoints = ListParams::default().labels("kubernetes.io/service-name=kubernetes");
    let (nodes, ranges, service, endpoints, entry, api_host, policies) = tokio::join!(
        read(nodes.list(&params)),
        read(ranges.list(&params)),
        read(services.get("kubernetes")),
        read(endpoints.list(&api_endpoints)),
        tokio::time::timeout(
            Duration::from_secs(3),
            resolve(config.public_entry.as_deref())
        ),
        tokio::time::timeout(Duration::from_secs(3), resolve(api_host)),
        read(policies.list(&params)),
    );

    let mut discovery = Discovery::default();
    let nodes = nodes.and_then(|list| discovery.read_nodes(list.items).ok());
    let services = ranges.and_then(|list| discovery.read_services(list.items).ok());
    let api = service
        .zip(endpoints)
        .and_then(|(service, list)| discovery.read_api_server(service, list.items).ok());
    let (nodes4, nodes6) = discovery.record(nodes, "nodes");
    let (services4, services6) = discovery.record(services, "service_cidrs");
    discovery.record(api, "api_server");
    let api_host = discovery.record(api_host.ok().flatten(), "api_server");
    discovery.networks.extend(api_host);
    let entry = discovery.record(entry.ok().flatten(), "public_entry");
    discovery.networks.extend(entry);
    let policies = discovery.record(policies.map(|list| list.items), "network_policies");
    let mut other_selectors = Vec::new();
    for mut policy in policies {
        if let Some(name) = policy.metadata.name.take()
            && !matches!(name.as_str(), BASELINE | ALLOWED)
            && let Some(labels) = egress_selector(policy)
        {
            if selects_template(labels.clone()) {
                discovery.conflicts.insert(name);
            } else {
                other_selectors.push((name, Selector::try_from(labels).unwrap_or_default()));
            }
        }
    }
    // Existing pods may have legacy labels or labels injected by admission.
    if !other_selectors.is_empty() {
        let pods = Api::<Pod>::namespaced(client.clone(), namespace);
        let live = read(pods.list_metadata(&ListParams::default().labels(MANAGED_SELECTOR))).await;
        let pods = discovery.record(live.map(|l| l.items), "network_policies");
        for (name, selector) in other_selectors {
            if pods
                .iter()
                .filter_map(|pod| pod.metadata.labels.as_ref())
                .any(|labels| selector.matches(labels))
            {
                discovery.conflicts.insert(name);
            }
        }
    }
    let v4 = nodes4 && services4 && discovery.conflicts.is_empty();
    let v6 = nodes6 && services6 && discovery.conflicts.is_empty();
    if discovery.conflicts.is_empty() {
        if !v4 {
            discovery.conflicts.insert("discovery:ipv4".into());
        }
        if !v6 && config.network.ipv6 {
            discovery.conflicts.insert("discovery:ipv6".into());
        }
    }
    (discovery, v4, v6)
}

// A reserved name alone is not proof of ownership. The only unmarked
// policies we adopt are the previous release's exact single-label selectors.
// Never take over an ingress policy, even if it carries our egress marker.
fn can_manage(name: &str, policy: &NetworkPolicy) -> bool {
    let Some(spec) = policy.spec.as_ref() else {
        return false;
    };
    let meta = &policy.metadata;
    let labels = meta.labels.as_ref();
    if spec.ingress.is_some()
        || !matches!(spec.policy_types.as_deref(), Some([kind]) if kind == "Egress")
        || meta
            .owner_references
            .as_ref()
            .is_some_and(|owners| !owners.is_empty())
        || labels
            .and_then(|l| l.get("app.kubernetes.io/managed-by"))
            .is_some_and(|owner| owner != "cdsctf")
    {
        return false;
    }
    if let Some(marker) = labels.and_then(|labels| labels.get(MARKER)) {
        return marker == name;
    }
    let internet = if name == ALLOWED { "true" } else { "false" };
    spec.pod_selector.as_ref() == Some(&selector(&[("cds/internet", internet)]))
}

fn mark(metadata: &mut ObjectMeta, name: &str) {
    metadata
        .labels
        .get_or_insert_default()
        .insert(MARKER.to_owned(), name.to_owned());
}

#[derive(Default)]
struct Observed {
    synced: bool,
    conflict: bool,
}

impl Observed {
    fn from_policy(name: &str, policy: &NetworkPolicy, desired: &Value) -> Result<Self> {
        let spec = policy.spec.as_ref().map(canonical).transpose()?;
        let conflict = !can_manage(name, policy);
        Ok(Self {
            conflict,
            synced: !conflict
                && policy.metadata.deletion_timestamp.is_none()
                && spec.as_ref() == Some(desired),
        })
    }
}

async fn sync(
    api: &Api<NetworkPolicy>,
    name: &str,
    spec: NetworkPolicySpec,
    apply: bool,
) -> Result<Observed> {
    let desired = canonical(&spec)?;
    for _ in 0..3 {
        let write = match api.get(name).await {
            Ok(mut current) => {
                let observed = Observed::from_policy(name, &current, &desired)?;
                if !apply || observed.synced || observed.conflict {
                    return Ok(observed);
                }
                ensure!(
                    current.metadata.deletion_timestamp.is_none(),
                    "policy is terminating"
                );
                ensure!(
                    current
                        .metadata
                        .resource_version
                        .as_deref()
                        .is_some_and(|v| !v.is_empty()),
                    "missing resourceVersion"
                );
                // Retain the server's UID, resourceVersion and unrelated
                // metadata. Replacing the complete spec also
                // drops stale selectors/rules.
                mark(&mut current.metadata, name);
                current.spec = Some(spec.clone());
                match api.replace(name, &Default::default(), &current).await {
                    Err(kube::Error::Api(status)) if status.code == 404 => continue,
                    result => result,
                }
            }
            Err(kube::Error::Api(status)) if status.code == 404 => {
                if !apply {
                    return Ok(Observed::default());
                }
                let mut policy = NetworkPolicy {
                    metadata: ObjectMeta {
                        name: Some(name.into()),
                        ..Default::default()
                    },
                    spec: Some(spec.clone()),
                };
                mark(&mut policy.metadata, name);
                api.create(&Default::default(), &policy).await
            }
            Err(error) => return Err(error.into()),
        };
        match write {
            Ok(saved) => {
                let observed = Observed::from_policy(name, &saved, &desired)?;
                ensure!(observed.synced, "API returned a different policy");
                return Ok(observed);
            }
            Err(kube::Error::Api(status)) if status.code == 409 => continue,
            Err(error) => return Err(error.into()),
        }
    }
    bail!("repeated NetworkPolicy write conflict")
}

pub(super) async fn reconcile(
    client: &Client,
    namespace: &str,
    config: &Config,
    apply: bool,
    api_host: Option<&str>,
) -> Result<Snapshot> {
    let policies = Api::namespaced(client.clone(), namespace);
    // Never remove a policy during migration. Establish the broad baseline
    // before inspecting or narrowing the old internet grant.
    let restricted = sync(&policies, BASELINE, baseline(), apply).await?;
    let (mut discovery, mut ipv4_ready, mut ipv6_ready) =
        discover(client, &policies, namespace, config, api_host).await;
    if restricted.conflict {
        discovery.conflicts.insert(BASELINE.into());
    }
    let network = &config.network;
    let destinations = destinations(network, &discovery.networks);
    let configured = !restricted.conflict && destinations.is_ok();
    let [mut v4, mut v6] = discovery.record(destinations.ok(), "excluded_cidrs");
    ipv4_ready &= configured && !v4.is_empty();
    ipv6_ready &= configured && !v6.is_empty();
    if !ipv4_ready {
        v4.clear();
    }
    if !ipv6_ready || !network.ipv6 {
        v6.clear();
    }
    let desired = allowed(configured, [v4, v6]);
    let internet = sync(&policies, ALLOWED, desired, apply).await?;
    if internet.conflict {
        discovery.conflicts.insert(ALLOWED.into());
        ipv4_ready = false;
        ipv6_ready = false;
    }
    Ok(Snapshot {
        fixed: FIXED.iter().map(|s| s.to_string()).collect(),
        discovered: discovery.networks.iter().map(ToString::to_string).collect(),
        conflicts: discovery.conflicts.into_iter().collect(),
        baseline_synced: restricted.synced,
        allowed_synced: internet.synced,
        ipv4_ready,
        ipv6_ready,
    })
}

#[cfg(test)]
mod tests {
    use std::{
        collections::BTreeMap,
        sync::{Arc, Mutex},
    };

    use axum::{
        Json, Router,
        extract::{Request, State},
        http::{Method, StatusCode},
    };
    use serde_json::json;

    use super::*;

    #[test]
    fn parses_only_cidrs_and_canonicalizes_host_bits_and_duplicates() {
        assert_eq!(
            normalize(&[
                "2001:db8:0::2/64".into(),
                " 192.0.2.12/24 ".into(),
                "192.0.2.0/24".into(),
                "192.0.2.0/30".into(),
                "2001:DB8::1/64".into(),
            ])
            .unwrap(),
            ["192.0.2.0/24", "2001:db8::/64"]
        );
        for invalid in [
            "",
            "host.example",
            "1.2.3.4",
            "10.0.0.0/33",
            "::/129",
            "::ffff:10.0.0.1/128",
        ] {
            assert!(normalize(&[invalid.into()]).is_err());
        }
    }

    #[test]
    fn exceptions_are_bounded_exact_and_do_not_merge_across_builtins() {
        let normalized = normalize_exceptions(&[
            "FD00::F/128".into(),
            "10.1.0.1/32".into(),
            "fd00::f/128".into(),
            "240.0.0.0/4".into(),
            "224.0.0.0/4".into(),
        ])
        .unwrap();
        assert_eq!(
            normalized,
            ["10.1.0.1/32", "224.0.0.0/4", "240.0.0.0/4", "fd00::f/128"]
        );
        assert_eq!(normalize_exceptions(&normalized).unwrap(), normalized);
        for invalid in [
            "0.0.0.0/0",
            "::/0",
            "224.0.0.0/3",
            "10.1.2.3/24",
            "fd00::1/64",
            "10.0.0.0/7",
            "10.1.2.3",
            "2001:db9::/48",
            "::ffff:10.0.0.1/128",
        ] {
            assert!(
                normalize_exceptions(&[invalid.into()]).is_err(),
                "{invalid}"
            );
        }
        assert!(normalize_exceptions(&vec!["10.0.0.0/8".into(); 256]).is_ok());
        assert!(normalize_exceptions(&vec!["10.0.0.0/8".into(); 257]).is_err());
    }

    fn grants(peers: &[NetworkPolicyPeer], raw: &str) -> bool {
        let ip = raw.parse::<IpAddr>().unwrap();
        peers.iter().any(|peer| {
            let rule = peer.ip_block.as_ref().unwrap();
            let parent = cidr(&rule.cidr).unwrap();
            parent.contains(&ip)
                && !rule.except.iter().flatten().any(|value| {
                    let net = cidr(value).unwrap();
                    assert!(parent.contains(&net) && net != parent);
                    net.contains(&ip)
                })
        })
    }

    #[test]
    fn exceptions_cannot_override_discovered_or_custom_exclusions() {
        let mut network = NetworkConfig {
            builtin_exceptions: [
                "10.0.0.0/8",
                "10.0.0.1/32",
                "192.168.8.0/24",
                "192.168.8.2/32",
                "192.168.9.1/32",
                "192.168.10.1/32",
                "192.168.11.2/32",
                "fd00::/64",
                "fd01::1/128",
            ]
            .map(String::from)
            .into(),
            excluded_cidrs: [
                "10.20.0.0/16",
                "192.168.8.0/26",
                "192.168.9.0/24",
                "fd00::100/120",
            ]
            .map(String::from)
            .into(),
            ..Default::default()
        };
        let discovered = [
            "10.40.0.0/24",
            "192.168.8.222/32",
            "192.168.10.1/32",
            "fd00::4/128",
        ]
        .map(|raw| cidr(raw).unwrap())
        .into();
        let [v4, v6] = destinations(&network, &discovered).unwrap();
        // One wildcard plus the non-redundant partial grants per family.
        assert_eq!((v4.len(), v6.len()), (3, 3));
        for ip in ["10.0.0.1", "10.12.0.1", "192.168.8.100", "192.168.11.2"] {
            assert!(grants(&v4, ip), "{ip}");
        }
        for ip in [
            "10.20.0.1",
            "10.40.0.8",
            "192.168.8.2",
            "192.168.8.222",
            "192.168.9.1",
            "192.168.10.1",
            "192.168.11.3",
            "172.17.0.1",
        ] {
            assert!(!grants(&v4, ip), "{ip}");
        }
        assert!(grants(&v6, "fd00::5") && grants(&v6, "fd01::1"));
        for ip in ["fd00::4", "fd00::101", "fd01::2", "fd02::1"] {
            assert!(!grants(&v6, ip), "{ip}");
        }
        network.excluded_cidrs = vec!["0.0.0.0/0".into(), "::/0".into()];
        assert!(
            destinations(&network, &discovered)
                .unwrap()
                .iter()
                .all(Vec::is_empty)
        );
    }

    #[test]
    fn only_additive_egress_selectors_that_can_overlap_are_conflicts() {
        let grants = |spec| {
            egress_selector(serde_json::from_value(json!({"spec":spec})).unwrap())
                .is_some_and(selects_template)
        };
        assert!(grants(json!({"podSelector":{},"egress":[{}]})));
        assert!(grants(
            json!({"podSelector":{"matchLabels":{"cds/internet":"false"}},"egress":[{}]})
        ));
        assert!(!grants(json!({"policyTypes":["Ingress"],"ingress":[{}]})));
        assert!(!grants(
            json!({"podSelector":{"matchLabels":{"app":"unrelated"}},"egress":[{}]})
        ));
        assert!(grants(
            json!({"podSelector":{"matchLabels":{"cds/challenge_id":"42"}},"egress":[{}]})
        ));
        assert!(!grants(json!({"policyTypes":["Egress"],"egress":[]})));
        assert!(!grants(
            json!({"podSelector":{"matchLabels":{"cds/app":"web"}},"egress":[{}]})
        ));
        assert!(!grants(json!({"podSelector":{"matchExpressions":[
            {"key":"cds/app","operator":"NotIn","values":["challenges"]}
        ]},"egress":[{}]})));
    }

    #[test]
    fn template_id_presence_follows_instance_mode() {
        let matches = |mode, key, operator| {
            selects_template(
                serde_json::from_value(json!({
                    "matchLabels":{"cds/mode":mode},
                    "matchExpressions":[{"key":key,"operator":operator}]
                }))
                .unwrap(),
            )
        };
        for mode in ["practice", "game", "debug"] {
            for key in [INSTANCE_ID, USER_ID, CHALLENGE_ID] {
                assert!(matches(mode, key, "Exists"));
                assert!(!matches(mode, key, "DoesNotExist"));
            }
            for key in [GAME_ID, TEAM_ID] {
                assert_eq!(matches(mode, key, "Exists"), mode == "game");
                assert_eq!(matches(mode, key, "DoesNotExist"), mode != "game");
            }
        }
        assert!(!selects_template(selector(&[
            ("cds/mode", "debug"),
            (GAME_ID, "42")
        ])));
    }

    #[derive(Default)]
    struct Mock {
        policies: BTreeMap<String, Value>,
        writes: Vec<String>,
        forbidden: Option<&'static str>,
        conflict: bool,
        ipv4_services_only: bool,
    }

    fn error(code: StatusCode) -> (StatusCode, Json<Value>) {
        (
            code,
            Json(
                json!({"apiVersion":"v1", "kind":"Status", "status":"Failure",
            "reason":code.canonical_reason(), "message":"mock", "code":code.as_u16()}),
            ),
        )
    }

    async fn respond(
        State(state): State<Arc<Mutex<Mock>>>,
        request: Request,
    ) -> (StatusCode, Json<Value>) {
        let (parts, body) = request.into_parts();
        let path = parts.uri.path().rsplit('/').next().unwrap();
        let bytes = axum::body::to_bytes(body, 1024 * 1024).await.unwrap();
        let mut state = state.lock().unwrap();
        let result = if parts.method == Method::GET {
            if state.forbidden == Some(path) {
                return error(StatusCode::FORBIDDEN);
            }
            match path {
                "nodes" => json!({"items":[{
                    "metadata":{"name":"node-1","uid":"host-uid"},
                    "spec":{"podCIDR":"10.40.0.0/24","podCIDRs":["10.40.0.0/24","fd00:1::/64"]},
                    "status":{"addresses":[
                        {"type":"InternalIP","address":"10.10.0.1"},
                        {"type":"ExternalIP","address":"192.0.2.4"},
                        {"type":"InternalIP","address":"fd00::1"}
                    ]}
                }]}),
                "servicecidrs" if state.ipv4_services_only => {
                    json!({"items":[{"spec":{"cidrs":["10.96.0.0/12"]}}]})
                }
                "servicecidrs" => {
                    json!({"items":[{"spec":{"cidrs":["10.96.0.0/12","fd00:2::/112"]}}]})
                }
                "kubernetes" => json!({"spec":{"clusterIP":"10.96.0.1"}}),
                "endpointslices" => {
                    json!({"items":[{"addressType":"IPv4","endpoints":[{"addresses":["192.0.2.3"]}]}]})
                }
                "pods" => {
                    json!({"items":[{"metadata":{"labels":{"cds/app":"challenges","injected":"yes"}}}]})
                }
                "networkpolicies" => json!({"items":state.policies.values().collect::<Vec<_>>() }),
                BASELINE | ALLOWED => match state.policies.get(path) {
                    Some(p) => p.clone(),
                    None => return error(StatusCode::NOT_FOUND),
                },
                _ => panic!("unexpected read {}", parts.uri),
            }
        } else {
            let mut value: Value = serde_json::from_slice(&bytes).unwrap();
            let name = value["metadata"]["name"].as_str().unwrap().to_owned();
            state.writes.push(name.clone());
            if let Some(previous) = state.policies.get(&name) {
                assert_eq!(parts.method, Method::PUT);
                assert_eq!(path, name);
                let mut expected = previous["metadata"].clone();
                expected["labels"][MARKER] = json!(name);
                assert_eq!(value["metadata"], expected);
                if state.conflict {
                    state.conflict = false;
                    state.policies.get_mut(&name).unwrap()["metadata"]["resourceVersion"] =
                        json!("concurrent");
                    return error(StatusCode::CONFLICT);
                }
            } else {
                assert_eq!(parts.method, Method::POST);
                value["metadata"]["uid"] = json!(format!("id-{name}"));
            }
            value["metadata"]["resourceVersion"] = json!(state.writes.len().to_string());
            state.policies.insert(name, value.clone());
            value
        };
        (StatusCode::OK, Json(result))
    }

    fn fixture() -> (Client, Arc<Mutex<Mock>>, Config) {
        let mock = Arc::new(Mutex::new(Mock::default()));
        let app = Router::new().fallback(respond).with_state(mock.clone());
        let config = serde_json::from_value(json!({
            "public_entry":"192.0.2.20",
            "network":{"excluded_cidrs":["203.0.113.12/32","fd12::/48","193.0.2.0/24","2001:db9::/48"],"ipv6":false,"revision":1}
        }))
        .unwrap();
        (Client::new(app, "ctf"), mock, config)
    }

    #[tokio::test]
    async fn baseline_precedes_dns_and_family_specific_internet_exceptions() {
        let (client, state, mut config) = fixture();
        let snapshot = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(snapshot.baseline_synced && snapshot.allowed_synced);
        assert!(snapshot.ipv4_ready && snapshot.ipv6_ready);
        assert!(snapshot.conflicts.is_empty());
        {
            let mock = state.lock().unwrap();
            assert_eq!(mock.writes, [BASELINE, ALLOWED]);
            assert_eq!(
                mock.policies[BASELINE]["spec"],
                json!({
                    "policyTypes":["Egress"],"podSelector":{"matchLabels":{"cds/app":"challenges"}}
                })
            );
            let policy = &mock.policies[ALLOWED]["spec"];
            assert_eq!(
                policy["podSelector"]["matchLabels"],
                json!({"cds/app":"challenges","cds/internet":"true"})
            );
            let rules = policy["egress"].as_array().unwrap();
            assert_eq!(rules.len(), 2);
            assert_eq!(
                rules[0],
                json!({
                    "ports":[{"protocol":"TCP","port":53},{"protocol":"UDP","port":53}],
                    "to":[{
                        "namespaceSelector":{"matchLabels":{"kubernetes.io/metadata.name":"kube-system"}},
                        "podSelector":{"matchLabels":{"k8s-app":"kube-dns"}}
                    }]
                })
            );
            assert_eq!(
                rules[1]["ports"],
                json!([{"protocol":"TCP"},{"protocol":"UDP"}])
            );
            let block = &rules[1]["to"][0]["ipBlock"];
            assert_eq!(block["cidr"], "0.0.0.0/0");
            let except = block["except"].as_array().unwrap();
            assert!(snapshot.fixed.contains(&"169.254.0.0/16".to_owned()));
            for raw in [
                "10.40.0.0/24",
                "10.96.0.0/12",
                "10.10.0.1/32",
                "10.96.0.1/32",
                "192.0.2.4/32",
                "192.0.2.3/32",
                "192.0.2.20/32",
            ] {
                assert!(
                    snapshot.discovered.iter().any(|s| s == raw),
                    "missing {raw}"
                );
                assert!(!except.contains(&json!(raw)), "redundant {raw}");
            }
            for raw in [
                "10.0.0.0/8",
                "192.0.2.0/24",
                "169.254.0.0/16",
                "100.64.0.0/10",
                "203.0.113.0/24",
                "193.0.2.0/24",
            ] {
                assert!(except.contains(&json!(raw)), "missing {raw}");
            }
            assert!(
                except
                    .iter()
                    .all(|n| cidr(n.as_str().unwrap()).unwrap().addr().is_ipv4())
            );
        }
        let network = &mut config.network;
        network.ipv6 = true;
        network.excluded_cidrs.push("0.0.0.0/0".into());
        let snapshot = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(!snapshot.ipv4_ready && snapshot.ipv6_ready);
        let mock = state.lock().unwrap();
        let rules = mock.policies[ALLOWED]["spec"]["egress"].as_array().unwrap();
        assert_eq!(rules.len(), 2);
        let block = &rules[1]["to"][0]["ipBlock"];
        assert_eq!(block["cidr"], "::/0");
        let except = block["except"].as_array().unwrap();
        assert_eq!(
            rules[1]["ports"],
            json!([{"protocol":"TCP"},{"protocol":"UDP"}])
        );
        assert!(except.contains(&json!("fc00::/7")));
        assert!(except.contains(&json!("2001:db9::/48")));
        assert!(!except.contains(&json!("fd12::/48")));
        assert!(
            except
                .iter()
                .all(|n| cidr(n.as_str().unwrap()).unwrap().addr().is_ipv6())
        );
    }

    #[tokio::test]
    async fn exceptions_follow_family_readiness_and_the_internet_selector() {
        let (client, state, mut config) = fixture();
        let old = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        config.network.builtin_exceptions = vec!["192.0.2.0/24".into(), "fd00::8/128".into()];
        let stale = reconcile(&client, "ctf", &config, false, None)
            .await
            .unwrap();
        assert!(stale.baseline_synced && !stale.allowed_synced);
        let snapshot = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert_eq!(old.fixed, snapshot.fixed);
        {
            let mock = state.lock().unwrap();
            assert_eq!(mock.writes, [BASELINE, ALLOWED, ALLOWED]);
            assert!(mock.policies[BASELINE]["spec"]["egress"].is_null());
            let rule = &mock.policies[ALLOWED]["spec"];
            assert_eq!(rule["podSelector"]["matchLabels"]["cds/internet"], "true");
            assert_eq!(rule["egress"].as_array().unwrap().len(), 2);
            let v4: Vec<NetworkPolicyPeer> =
                serde_json::from_value(rule["egress"][1]["to"].clone()).unwrap();
            assert!(grants(&v4, "192.0.2.12"));
            for ip in ["192.0.2.3", "192.0.2.4", "192.0.2.20"] {
                assert!(!grants(&v4, ip), "{ip}");
            }
        }
        config.network.ipv6 = true;
        reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert_eq!(
            state.lock().unwrap().policies[ALLOWED]["spec"]["egress"][2]["to"][1]["ipBlock"]["cidr"],
            "fd00::8/128"
        );
        state.lock().unwrap().ipv4_services_only = true;
        let snapshot = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(snapshot.ipv4_ready && !snapshot.ipv6_ready);
        assert_eq!(
            state.lock().unwrap().policies[ALLOWED]["spec"]["egress"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        config.network.builtin_exceptions.push("10.0.0.1/8".into());
        let snapshot = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(!snapshot.ipv4_ready && !snapshot.ipv6_ready);
        assert!(
            snapshot
                .conflicts
                .iter()
                .any(|reason| reason == "discovery:excluded_cidrs")
        );
        assert!(state.lock().unwrap().policies[ALLOWED]["spec"]["egress"].is_null());
    }

    #[tokio::test]
    async fn checks_drift_without_writing_and_retries_stale_replacements() {
        let (client, state, config) = fixture();
        let before = reconcile(&client, "ctf", &config, false, None)
            .await
            .unwrap();
        assert!(!before.baseline_synced && !before.allowed_synced);
        assert!(state.lock().unwrap().writes.is_empty());
        let initial = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(initial.baseline_synced && initial.allowed_synced);
        {
            let mut mock = state.lock().unwrap();
            let rules = mock.policies.get_mut(ALLOWED).unwrap()["spec"]["egress"]
                .as_array_mut()
                .unwrap();
            rules[0]["ports"].as_array_mut().unwrap().reverse();
            rules[1]["to"][0]["ipBlock"]["except"]
                .as_array_mut()
                .unwrap()
                .reverse();
            rules.reverse();
        }
        let repeated = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(repeated.baseline_synced && repeated.allowed_synced);
        {
            let mut mock = state.lock().unwrap();
            assert_eq!(mock.writes.len(), 2);
            let policy = mock.policies.get_mut(ALLOWED).unwrap();
            policy["spec"]["egress"][0]["to"][0]["ipBlock"]["except"] = json!([]);
            policy["spec"]["podSelector"]["matchExpressions"] =
                json!([{"key":"other","operator":"Exists"}]);
            mock.conflict = true;
        }
        let drift = reconcile(&client, "ctf", &config, false, None)
            .await
            .unwrap();
        assert!(drift.baseline_synced && !drift.allowed_synced);
        assert_eq!(state.lock().unwrap().writes.len(), 2);
        let repaired = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(repaired.baseline_synced && repaired.allowed_synced);
        let mock = state.lock().unwrap();
        assert_eq!(mock.writes, [BASELINE, ALLOWED, ALLOWED, ALLOWED]);
        assert!(mock.policies[ALLOWED]["spec"]["podSelector"]["matchExpressions"].is_null());
    }

    #[tokio::test]
    async fn missing_discovery_or_unmanaged_grants_never_leave_a_public_exception() {
        let (client, state, config) = fixture();
        for (path, code) in [
            ("nodes", "discovery:nodes"),
            ("servicecidrs", "discovery:service_cidrs"),
            ("kubernetes", "discovery:api_server"),
            ("endpointslices", "discovery:api_server"),
            ("networkpolicies", "discovery:network_policies"),
        ] {
            state.lock().unwrap().forbidden = None;
            reconcile(&client, "ctf", &config, true, None)
                .await
                .unwrap();
            state.lock().unwrap().forbidden = Some(path);
            let snapshot = reconcile(&client, "ctf", &config, true, None)
                .await
                .unwrap();
            assert!(!snapshot.ipv4_ready && !snapshot.ipv6_ready);
            assert_eq!(snapshot.conflicts, [code]);
            assert_eq!(
                state.lock().unwrap().policies[ALLOWED]["spec"]["egress"],
                json!([dns()])
            );
        }
        {
            let mut mock = state.lock().unwrap();
            mock.forbidden = None;
            mock.policies.insert(
                "other".into(),
                json!({"metadata":{"name":"other"},"spec":{"egress":[{}]}}),
            );
        }
        let snapshot = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert_eq!(snapshot.conflicts, ["other"]);
    }

    #[tokio::test]
    async fn incomplete_ipv6_discovery_preserves_ipv4_only() {
        let (client, state, mut config) = fixture();
        state.lock().unwrap().ipv4_services_only = true;
        config.network.ipv6 = true;
        let snapshot = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(snapshot.ipv4_ready && !snapshot.ipv6_ready);
        assert_eq!(snapshot.conflicts, ["discovery:ipv6"]);
        let mock = state.lock().unwrap();
        let rules = mock.policies[ALLOWED]["spec"]["egress"].as_array().unwrap();
        assert_eq!(rules.len(), 2);
        assert_eq!(rules[1]["to"][0]["ipBlock"]["cidr"], "0.0.0.0/0");
    }

    #[tokio::test]
    async fn unrelated_selectors_ignore_other_apps_but_cover_injected_labels() {
        let (client, state, config) = fixture();
        for (name, labels) in [
            ("other", json!({"app":"web"})),
            ("overlap", json!({"injected":"yes"})),
        ] {
            state.lock().unwrap().policies.insert(
                name.into(),
                json!({
                    "metadata":{"name":name},
                    "spec":{"podSelector":{"matchLabels":labels},"egress":[{}]}
                }),
            );
        }
        let snapshot = reconcile(&client, "ctf", &config, false, None)
            .await
            .unwrap();
        assert_eq!(snapshot.conflicts, ["overlap"]);
        assert!(state.lock().unwrap().writes.is_empty());
    }

    #[tokio::test]
    async fn invalid_saved_network_settings_cannot_open_egress() {
        let (client, state, mut config) = fixture();
        config.network.excluded_cidrs.push("invalid".into());
        let snapshot = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(!snapshot.ipv4_ready && !snapshot.ipv6_ready);
        assert_eq!(snapshot.conflicts, ["discovery:excluded_cidrs"]);
        assert!(state.lock().unwrap().policies[ALLOWED]["spec"]["egress"].is_null());
    }

    #[tokio::test]
    async fn adopts_only_legacy_egress_selectors_and_marks_both_policies() {
        let (client, state, config) = fixture();
        for (name, internet) in [(BASELINE, "false"), (ALLOWED, "true")] {
            state.lock().unwrap().policies.insert(name.into(), json!({
                "metadata":{"name":name,"uid":name,"resourceVersion":"1","annotations":{"keep":"yes"}},
                "spec":{"policyTypes":["Egress"], "podSelector":{"matchLabels":{"cds/internet":internet}}}
            }));
        }
        let snapshot = reconcile(&client, "ctf", &config, true, None)
            .await
            .unwrap();
        assert!(snapshot.baseline_synced && snapshot.allowed_synced);
        let mock = state.lock().unwrap();
        assert_eq!(mock.writes, [BASELINE, ALLOWED]);
        for name in [BASELINE, ALLOWED] {
            let meta = &mock.policies[name]["metadata"];
            assert_eq!(meta["labels"][MARKER], name);
            assert_eq!(meta["annotations"]["keep"], "yes");
            assert_eq!(meta["uid"], name);
        }
    }

    #[tokio::test]
    async fn collisions_with_ingress_or_foreign_policies_are_never_overwritten() {
        let (client, state, config) = fixture();
        let baseline = json!({
            "metadata":{"name":BASELINE,"labels":{(MARKER):BASELINE},"resourceVersion":"8"},
            "spec":{"policyTypes":["Egress","Ingress"],"ingress":[{}],
                    "podSelector":{"matchLabels":{"cds/internet":"false"}}}
        });
        let allowed = json!({
            "metadata":{"name":ALLOWED,"resourceVersion":"9"},
            "spec":{"policyTypes":["Egress"], "podSelector":{"matchLabels":{"app":"unrelated"}}}
        });
        {
            let mut mock = state.lock().unwrap();
            mock.policies.insert(BASELINE.into(), baseline.clone());
            mock.policies.insert(ALLOWED.into(), allowed.clone());
        }
        for apply in [false, true] {
            let snapshot = reconcile(&client, "ctf", &config, apply, None)
                .await
                .unwrap();
            assert!(!snapshot.baseline_synced && !snapshot.allowed_synced);
            assert!(!snapshot.ipv4_ready && !snapshot.ipv6_ready);
            assert_eq!(snapshot.conflicts, [ALLOWED, BASELINE]);
        }
        let mock = state.lock().unwrap();
        assert!(mock.writes.is_empty());
        assert_eq!(mock.policies[BASELINE], baseline);
        assert_eq!(mock.policies[ALLOWED], allowed);
    }

    #[tokio::test]
    async fn kubeconfig_endpoint_is_covered_and_bad_addresses_fail_closed() {
        let (client, state, config) = fixture();
        let snapshot = reconcile(&client, "ctf", &config, true, Some("193.0.3.1"))
            .await
            .unwrap();
        assert!(snapshot.discovered.contains(&"193.0.3.1/32".to_string()));
        assert!(state.lock().unwrap().policies[ALLOWED]["spec"]["egress"][1]["to"][0]["ipBlock"]["except"]
            .as_array().unwrap().contains(&json!("193.0.3.1/32")));
        let snapshot = reconcile(&client, "ctf", &config, false, Some("[2001:db9::1]"))
            .await
            .unwrap();
        assert!(snapshot.discovered.contains(&"2001:db9::1/128".to_string()));
        let snapshot = reconcile(&client, "ctf", &config, true, Some("0.0.0.0"))
            .await
            .unwrap();
        assert!(!snapshot.ipv4_ready && !snapshot.ipv6_ready);
        assert_eq!(snapshot.conflicts, ["discovery:api_server"]);
        assert_eq!(
            state.lock().unwrap().policies[ALLOWED]["spec"]["egress"],
            json!([dns()])
        );
    }

    #[tokio::test]
    async fn denied_policy_read_is_never_treated_as_absence() {
        let (client, state, config) = fixture();
        state.lock().unwrap().forbidden = Some(BASELINE);
        assert!(
            reconcile(&client, "ctf", &config, true, None)
                .await
                .is_err()
        );
        assert!(state.lock().unwrap().writes.is_empty());
    }
}
