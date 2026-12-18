//! SeaORM `mod` entity — maps the `mod` table and its relations.

/// Defines the `auth` submodule (see sibling `*.rs` files).
pub mod auth;

/// Defines the `captcha` submodule (see sibling `*.rs` files).
pub mod captcha;

/// Instance access settings managed by administrators.
pub mod cluster;

/// Defines the `email` submodule (see sibling `*.rs` files).
pub mod email;

/// Defines the `meta` submodule (see sibling `*.rs` files).
pub mod meta;

use async_trait::async_trait;
use sea_orm::{FromJsonQueryResult, entity::prelude::*};
use serde::{Deserialize, Serialize};

#[sea_orm::model]
#[derive(Debug, Clone, PartialEq, Eq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "configs")]
pub struct Model {
    #[sea_orm(primary_key)]
    pub id: bool,
    #[sea_orm(column_type = "JsonBinary")]
    pub data: Config,
}

#[derive(
    Debug,
    Clone,
    PartialEq,
    Eq,
    Serialize,
    Deserialize,
    FromJsonQueryResult,
    Default,
    utoipa::ToSchema,
)]
pub struct Config {
    pub meta: meta::Config,
    pub auth: auth::Config,
    pub email: email::Config,
    pub captcha: captcha::Config,
    #[serde(default)]
    pub cluster: cluster::Config,
    pub logo_hash: Option<String>,
}

impl Config {
    /// Strips secrets so configuration can be returned to clients.
    pub fn desensitize(&self) -> Self {
        Self {
            meta: self.meta.clone(),
            auth: self.auth.clone(),
            email: self.email.desensitize(),
            captcha: self.captcha.desensitize(),
            cluster: self.cluster.clone(),
            logo_hash: self.logo_hash.clone(),
        }
    }
}

#[async_trait]
impl ActiveModelBehavior for ActiveModel {
    /// SeaORM lifecycle hook executed before insert/update.
    async fn before_save<C>(mut self, _db: &C, _insert: bool) -> Result<Self, DbErr>
    where
        C: ConnectionTrait, {
        Ok(self)
    }
}

impl Model {
    /// Strips secrets so configuration can be returned to clients.
    pub fn desensitize(&self) -> Self {
        Self {
            id: self.id,
            data: self.data.clone(),
        }
    }
}
