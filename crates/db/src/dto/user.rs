use sea_orm::{DeriveActiveEnum, EnumIter, FromQueryResult, prelude::StringLen};
use serde::{Deserialize, Serialize};

/// Coarse-grained capabilities understood by the API.
///
/// The Rust enum keeps permission checks type-safe while its stable string
/// values remain the wire and PostgreSQL representation.
#[derive(
    Clone,
    Copy,
    Debug,
    PartialEq,
    Eq,
    EnumIter,
    DeriveActiveEnum,
    Serialize,
    Deserialize,
    utoipa::ToSchema,
)]
#[sea_orm(rs_type = "String", db_type = "String(StringLen::None)")]
pub enum Permission {
    #[sea_orm(string_value = "basic")]
    #[serde(rename = "basic")]
    Basic,
    #[sea_orm(string_value = "management:config")]
    #[serde(rename = "management:config")]
    ManagementConfig,
    #[sea_orm(string_value = "management:challenge")]
    #[serde(rename = "management:challenge")]
    ManagementChallenge,
    #[sea_orm(string_value = "management:game")]
    #[serde(rename = "management:game")]
    ManagementGame,
    #[sea_orm(string_value = "management:user")]
    #[serde(rename = "management:user")]
    ManagementUser,
    #[sea_orm(string_value = "management:cluster")]
    #[serde(rename = "management:cluster")]
    ManagementCluster,
    #[sea_orm(string_value = "management:bulletin")]
    #[serde(rename = "management:bulletin")]
    ManagementBulletin,
    #[sea_orm(string_value = "management:note")]
    #[serde(rename = "management:note")]
    ManagementNote,
}

#[derive(
    Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromQueryResult, utoipa::ToSchema,
)]
pub struct UserAccountView {
    pub id: i64,
    pub name: String,
    pub username: String,
    pub banned: bool,
    pub permissions: Vec<Permission>,
    pub description: Option<String>,
    #[serde(skip_serializing)]
    #[schema(ignore)]
    pub hashed_password: String,
    pub avatar_hash: Option<String>,
    #[serde(with = "crate::time_format")]
    pub created_at: time::OffsetDateTime,
    #[serde(with = "crate::time_format")]
    pub updated_at: time::OffsetDateTime,
}

#[derive(
    Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromQueryResult, utoipa::ToSchema,
)]
pub struct UserSummary {
    pub id: i64,
    pub name: String,
    pub username: String,
    pub avatar_hash: Option<String>,
}

#[derive(
    Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromQueryResult, utoipa::ToSchema,
)]
pub struct UserProfile {
    pub id: i64,
    pub name: String,
    pub username: String,
    pub description: Option<String>,
    pub avatar_hash: Option<String>,
    #[serde(with = "crate::time_format")]
    pub created_at: time::OffsetDateTime,
}

impl From<&UserAccountView> for UserProfile {
    fn from(user: &UserAccountView) -> Self {
        Self {
            id: user.id,
            name: user.name.clone(),
            username: user.username.clone(),
            description: user.description.clone(),
            avatar_hash: user.avatar_hash.clone(),
            created_at: user.created_at,
        }
    }
}

#[cfg(test)]
mod tests {
    use sea_orm::ActiveEnum;

    use super::{Permission, UserProfile};

    #[test]
    fn management_permissions_round_trip_through_json_and_sea_orm() {
        for (permission, value) in [
            (Permission::ManagementConfig, "management:config"),
            (Permission::ManagementCluster, "management:cluster"),
            (Permission::ManagementChallenge, "management:challenge"),
            (Permission::ManagementGame, "management:game"),
            (Permission::ManagementUser, "management:user"),
            (Permission::ManagementBulletin, "management:bulletin"),
            (Permission::ManagementNote, "management:note"),
        ] {
            assert_eq!(permission.to_value(), value);
            assert_eq!(
                Permission::try_from_value(&value.to_owned()).unwrap(),
                permission
            );
            let json = serde_json::to_value(permission).unwrap();
            assert_eq!(json, value);
            assert_eq!(
                serde_json::from_value::<Permission>(json).unwrap(),
                permission
            );
        }
    }

    #[test]
    fn profile_serialization_excludes_account_and_moderation_state() {
        let profile = UserProfile {
            id: 1,
            name: "User".to_owned(),
            username: "user".to_owned(),
            description: Some("bio".to_owned()),
            avatar_hash: Some("avatar".to_owned()),
            created_at: time::OffsetDateTime::from_unix_timestamp(1_700_000_000).unwrap(),
        };

        assert_eq!(
            serde_json::to_value(profile).unwrap(),
            serde_json::json!({
                "id": 1,
                "name": "User",
                "username": "user",
                "description": "bio",
                "avatar_hash": "avatar",
                "created_at": "2023-11-14T22:13:20Z",
            })
        );
    }
}
