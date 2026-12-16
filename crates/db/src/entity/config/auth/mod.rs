//! Registration availability is per login method. Basic access is site-wide.

use sea_orm::FromJsonQueryResult;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Eq, PartialEq, utoipa::ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum BasicGrantPolicy {
    Immediate,
    EmailVerification,
    Manual,
}

#[derive(
    Clone, Debug, Serialize, Deserialize, FromJsonQueryResult, Eq, PartialEq, utoipa::ToSchema,
)]
pub struct Config {
    pub local_registration_enabled: bool,
    pub basic_grant_policy: BasicGrantPolicy,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            local_registration_enabled: true,
            basic_grant_policy: BasicGrantPolicy::Manual,
        }
    }
}
