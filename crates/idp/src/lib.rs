//! Lua-backed identity provider adapters.
//!
//! Scripts expose top-level `login(params)` and `bind(params, user)` functions.
//! JSON and HTTP integrations are available as top-level `json` and `http`
//! libraries.
//! A script may assert `email_verified = true` for the exact `email` it
//! verified with the provider. Never derive that assertion from callback
//! params.

use std::{collections::HashMap, sync::Arc};

use cds_engine::{ConfigureLua, mlua::Lua, traits::EngineError};
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct IdentityPayload {
    pub auth_key: String,
    #[serde(default)]
    pub email_verified: bool,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub data: HashMap<String, String>,
}

impl IdentityPayload {
    /// Use the same normalization as account registration.
    pub fn verifies_email(&self, address: &str) -> bool {
        self.email_verified
            && self.data.get("email").is_some_and(|email| {
                !email.is_empty() && email.to_lowercase() == address.to_lowercase()
            })
    }
}

#[derive(Default, Deserialize)]
struct ScriptResult {
    // Legacy scripts can return arbitrary string metadata, including "true".
    // Only a Lua boolean is a verification claim.
    #[serde(default)]
    email_verified: serde_json::Value,
    #[serde(flatten)]
    data: HashMap<String, String>,
}

#[derive(Debug, Error)]
pub enum IdpError {
    #[error("missing idp field: {0}")]
    MissingField(String),
    #[error("invalid idp field: {0}")]
    InvalidField(String),
    #[error("script error: {0}")]
    ScriptError(String),
    #[error("engine error: {0}")]
    EngineError(#[from] EngineError),
}

#[derive(Clone, Debug, Default)]
pub struct Idp;

impl Idp {
    fn configure_lua() -> Arc<ConfigureLua> {
        Arc::new(|_lua: &Lua| Ok(()))
    }

    fn key(idp_id: impl ToString) -> String {
        format!("idp/{}", idp_id.to_string())
    }

    pub async fn lint(script: impl AsRef<str>) -> Result<(), EngineError> {
        let configure = Self::configure_lua();
        cds_engine::lint(script, &["login", "bind"], configure.as_ref()).await
    }

    pub async fn preload(
        idp_id: impl ToString,
        script: impl AsRef<str>,
    ) -> Result<(), EngineError> {
        cds_engine::preload(Self::key(idp_id), script, None).await
    }

    pub async fn login(
        idp_id: impl ToString,
        params: HashMap<String, String>,
    ) -> Result<IdentityPayload, IdpError> {
        let configure = Self::configure_lua();
        let result = cds_engine::execute_json(
            Self::key(idp_id),
            "login",
            &[serde_json::to_value(params)
                .map_err(|error| EngineError::OtherError(error.into()))?],
            configure.as_ref(),
        )
        .await?;
        Self::decode_payload(result)
    }

    pub async fn bind(
        idp_id: impl ToString,
        params: HashMap<String, String>,
        user: HashMap<String, String>,
    ) -> Result<IdentityPayload, IdpError> {
        let configure = Self::configure_lua();
        let result = cds_engine::execute_json(
            Self::key(idp_id),
            "bind",
            &[
                serde_json::to_value(params)
                    .map_err(|error| EngineError::OtherError(error.into()))?,
                serde_json::to_value(user)
                    .map_err(|error| EngineError::OtherError(error.into()))?,
            ],
            configure.as_ref(),
        )
        .await?;
        Self::decode_payload(result)
    }

    fn decode_payload(result: ScriptResult) -> Result<IdentityPayload, IdpError> {
        let data = result.data;
        let auth_key = data
            .get("auth_key")
            .cloned()
            .ok_or_else(|| IdpError::MissingField("auth_key".to_owned()))?;
        if auth_key.is_empty() || auth_key.len() > 255 {
            return Err(IdpError::InvalidField("auth_key".to_owned()));
        }
        let email_verified = result.email_verified == serde_json::Value::Bool(true)
            && data.get("email").is_some_and(|email| !email.is_empty());
        Ok(IdentityPayload {
            auth_key,
            email_verified,
            data,
        })
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::{Idp, ScriptResult};

    const DEFAULT: &str =
        include_str!("../../../web/src/pages/admin/auth/idp_id/_blocks/examples/default.lua");
    const GITHUB: &str =
        include_str!("../../../web/src/pages/admin/auth/idp_id/_blocks/examples/github.lua");
    const CAS: &str =
        include_str!("../../../web/src/pages/admin/auth/idp_id/_blocks/examples/cas.lua");

    #[test]
    fn decodes_identity_payload() {
        let payload = Idp::decode_payload(ScriptResult {
            data: HashMap::from([
                ("auth_key".to_owned(), "42".to_owned()),
                ("username".to_owned(), "ela".to_owned()),
            ]),
            ..Default::default()
        })
        .unwrap();
        assert_eq!(payload.auth_key, "42");
        assert_eq!(payload.data["username"], "ela");
        assert!(!payload.email_verified);
    }

    #[test]
    fn rejects_invalid_auth_keys() {
        for key in [String::new(), "x".repeat(256)] {
            assert!(
                Idp::decode_payload(ScriptResult {
                    data: HashMap::from([("auth_key".to_owned(), key)]),
                    ..Default::default()
                })
                .is_err()
            );
        }
    }

    #[tokio::test]
    async fn scripts_can_use_global_libraries() {
        let script = "function login(params) return { auth_key = json.encode(params) } end function bind(params, user) return login(params) end";
        Idp::preload("global-libraries", script).await.unwrap();
        let payload = Idp::login(
            "global-libraries",
            HashMap::from([("answer".to_owned(), "42".to_owned())]),
        )
        .await
        .unwrap();
        assert_eq!(payload.auth_key, r#"{"answer":"42"}"#);
    }

    #[tokio::test]
    async fn only_an_explicit_boolean_verifies_the_returned_address() {
        let script = r#"
            function login(params)
                local claims = {yes = true, no = false, legacy = "true", number = 1}
                return {
                    auth_key = "42",
                    email = params.mode ~= "missing" and "Student@Example.test" or nil,
                    email_verified = params.mode == "missing" or claims[params.mode]
                }
            end
            function bind(params, user) return login(params) end
        "#;
        Idp::preload("verified-email", script).await.unwrap();
        for mode in ["yes", "no", "legacy", "number", "missing", "omitted"] {
            let params = HashMap::from([("mode".to_owned(), mode.to_owned())]);
            let payload = Idp::login("verified-email", params.clone()).await.unwrap();
            assert_eq!(payload.email_verified, mode == "yes");
            assert_eq!(
                payload.verifies_email("student@example.test"),
                mode == "yes"
            );
            assert!(!payload.verifies_email("another@example.test"));
            assert!(!payload.data.contains_key("email_verified"));
            let binding = Idp::bind("verified-email", params, HashMap::new())
                .await
                .unwrap();
            assert_eq!(binding.email_verified, mode == "yes");
        }
    }

    #[tokio::test]
    async fn github_only_attests_the_primary_address_from_the_email_api() {
        let mock = r#"
            local mode
            function http.request(method, url, headers, body)
                if method == "POST" then
                    mode = json.decode(body).code
                    return {status = 200, body = '{"access_token":"test"}'}
                elseif url == "https://api.github.com/user" then
                    return {status = 200, body = '{"id":42,"login":"student","email":"profile@example.test","name":null}'}
                elseif url == "https://api.github.com/user/emails" then
                    if mode == "unavailable" then return {status = 403} end
                    return {status = 200, body = json.encode({
                        {email = "other@example.test", primary = false, verified = true},
                        {email = "primary@example.test", primary = true, verified = mode == "verified"}
                    })}
                end
                error("unexpected endpoint")
            end
        "#;
        Idp::preload("github-email", &format!("{mock}\n{GITHUB}"))
            .await
            .unwrap();
        for mode in ["verified", "unverified", "unavailable"] {
            let identity = Idp::login(
                "github-email",
                HashMap::from([("code".into(), mode.into())]),
            )
            .await
            .unwrap();
            assert_eq!(
                identity.data["email"],
                if mode == "unavailable" {
                    "profile@example.test"
                } else {
                    "primary@example.test"
                }
            );
            assert_eq!(
                identity.verifies_email("primary@example.test"),
                mode == "verified"
            );
            assert!(!identity.verifies_email("profile@example.test"));
            assert!(!identity.verifies_email("other@example.test"));
        }
    }

    #[tokio::test]
    async fn bundled_templates_lint() {
        for script in [DEFAULT, GITHUB, CAS] {
            Idp::lint(script).await.unwrap();
        }
    }
}
