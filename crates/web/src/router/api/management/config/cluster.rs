use cds_db::config::cluster::{Config, Traffic};
use serde::Deserialize;
use serde_json::json;

use crate::{traits::WebError, util::cluster::normalize_public_entry};

#[derive(Debug, Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UpdateClusterRequest {
    traffic: Option<Traffic>,
    /// Omit to retain the saved address. An explicit null clears it.
    #[serde(default, with = "serde_with::rust::double_option")]
    #[schema(value_type = Option<String>)]
    public_entry: Option<Option<String>>,
}

impl UpdateClusterRequest {
    pub fn apply(self, mut config: Config) -> Result<Config, WebError> {
        if let Some(traffic) = self.traffic {
            config.traffic = traffic;
        }
        if let Some(entry) = self.public_entry {
            config.public_entry = entry;
        }
        config.public_entry = config
            .public_entry
            .as_deref()
            .map(normalize_public_entry)
            .transpose()?;
        if config.traffic == Traffic::Expose && config.public_entry.is_none() {
            return Err(WebError::BadRequest(json!("invalid_public_entry")));
        }
        Ok(config)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_hosts_without_url_components() {
        for invalid in [
            "",
            "0.0.0.0",
            "::",
            "999.168.1.2",
            "https://node",
            "host:80",
            "node/path",
            "foo@host",
            "*.example.com",
            "bad host",
            "[::1]:80",
        ] {
            assert!(normalize_public_entry(invalid).is_err(), "{invalid}");
        }
        assert_eq!(
            normalize_public_entry(" CTF.Example ").unwrap(),
            "ctf.example"
        );
        assert_eq!(
            normalize_public_entry("[2001:db8::1]").unwrap(),
            "2001:db8::1"
        );
        assert_eq!(normalize_public_entry("192.0.2.1").unwrap(), "192.0.2.1");
    }

    #[test]
    fn node_port_requires_a_host_and_mode_changes_keep_the_address() {
        let patch = |json| serde_json::from_value::<UpdateClusterRequest>(json).unwrap();
        let expose = || patch(json!({"traffic":"expose"}));
        assert!(expose().apply(Config::default()).is_err());
        let config = patch(json!({"public_entry":"node.example"}))
            .apply(Config::default())
            .unwrap();
        let config = expose().apply(config).unwrap();
        assert_eq!(config.traffic, Traffic::Expose);
        assert!(
            patch(json!({"public_entry":null}))
                .apply(config.clone())
                .is_err()
        );
        let config = patch(json!({"traffic":"proxy"})).apply(config).unwrap();
        assert_eq!(config.traffic, Traffic::Proxy);
        assert_eq!(config.public_entry.as_deref(), Some("node.example"));
        let config = patch(json!({"public_entry":null})).apply(config).unwrap();
        assert_eq!(config, Config::default());
        assert!(
            serde_json::from_value::<UpdateClusterRequest>(json!({"namespace":"other"})).is_err()
        );
    }
}
