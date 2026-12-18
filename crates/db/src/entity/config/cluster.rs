//! Access settings for challenge instances.

use serde::{Deserialize, Deserializer, Serialize};

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Traffic {
    Expose,
    #[default]
    Proxy,
}

#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize, utoipa::ToSchema)]
#[schema(as = ClusterConfig)]
pub struct Config {
    #[serde(default, deserialize_with = "deserialize_traffic")]
    pub traffic: Traffic,
    pub public_entry: Option<String>,
    #[serde(default)]
    pub network: NetworkConfig,
}

#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize, utoipa::ToSchema)]
pub struct NetworkConfig {
    pub revision: u64,
    pub excluded_cidrs: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub builtin_exceptions: Vec<String>,
    pub ipv6: bool,
}

// Legacy rows may contain a null mode. Always write a concrete mode.
fn deserialize_traffic<'de, D: Deserializer<'de>>(value: D) -> Result<Traffic, D::Error> {
    Ok(Option::<Traffic>::deserialize(value)?.unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::config::Config as SiteConfig;

    #[test]
    fn missing_or_null_traffic_defaults_to_an_explicit_proxy() {
        let mut row = serde_json::to_value(SiteConfig::default()).unwrap();
        row.as_object_mut().unwrap().remove("cluster");
        for cluster in [None, Some(json!({})), Some(json!({"traffic": null}))] {
            if let Some(cluster) = cluster {
                row["cluster"] = cluster;
            }
            let saved: SiteConfig = serde_json::from_value(row.clone()).unwrap();
            assert_eq!(saved.cluster, Config::default());
            assert_eq!(
                serde_json::to_value(saved).unwrap()["cluster"],
                json!({"traffic": "proxy", "public_entry": null, "network": NetworkConfig::default()})
            );
        }
    }

    #[test]
    fn existing_network_settings_support_optional_builtin_exceptions() {
        let row = json!({"revision":7, "excluded_cidrs":["192.0.2.0/24"], "ipv6":true});
        let mut network: NetworkConfig = serde_json::from_value(row.clone()).unwrap();
        assert!(network.builtin_exceptions.is_empty());
        assert_eq!(serde_json::to_value(&network).unwrap(), row);
        network.builtin_exceptions.push("10.0.1.7/32".into());
        let saved = serde_json::to_value(&network).unwrap();
        assert_eq!(
            serde_json::from_value::<NetworkConfig>(saved).unwrap(),
            network
        );
    }

    #[test]
    fn legacy_check_results_are_ignored_without_changing_network_settings() {
        let mut row = json!({
            "traffic": "expose",
            "public_entry": "node.example",
            "network": {"revision": 7, "excluded_cidrs": ["192.0.2.0/24"], "ipv6": true},
            "verification": {"started_at": 1, "checked_at": null, "checks": [], "fingerprint": "old"}
        });
        let config: Config = serde_json::from_value(row.clone()).unwrap();
        row.as_object_mut().unwrap().remove("verification");
        assert_eq!(serde_json::to_value(config).unwrap(), row);
    }

    #[test]
    fn stored_access_mode_and_address_round_trip() {
        for (name, traffic) in [("expose", Traffic::Expose), ("proxy", Traffic::Proxy)] {
            let row = json!({"traffic": name, "public_entry": "node.example", "network": NetworkConfig::default()});
            let saved: Config = serde_json::from_value(row.clone()).unwrap();
            assert_eq!(saved.traffic, traffic);
            assert_eq!(saved.public_entry.as_deref(), Some("node.example"));
            assert_eq!(serde_json::to_value(saved).unwrap(), row);
        }
        let legacy: Config = serde_json::from_value(json!({
            "traffic": null, "public_entry": "node.example"
        }))
        .unwrap();
        assert_eq!(legacy.traffic, Traffic::Proxy);
        assert_eq!(legacy.public_entry.as_deref(), Some("node.example"));
    }
}
