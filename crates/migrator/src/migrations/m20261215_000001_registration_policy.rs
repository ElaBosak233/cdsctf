//! Keep existing registration switches and introduce a single site-wide grant
//! policy.

use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager.get_connection().execute_unprepared(
            r#"
            UPDATE configs SET data = jsonb_set(data, '{auth}', jsonb_build_object(
                'local_registration_enabled', COALESCE(
                    (data #>> '{auth,local_registration_enabled}')::boolean,
                    (data #>> '{auth,registration_enabled}')::boolean,
                    true
                ),
                'basic_grant_policy', 'manual'
            ));
            UPDATE configs SET data = jsonb_set(data, '{auth,basic_grant_policy}', '"email_verification"')
            WHERE (data #>> '{email,enabled}')::boolean
              AND ((data #>> '{auth,local_registration_enabled}')::boolean
                   OR EXISTS (SELECT 1 FROM idps WHERE registration_enabled));

            -- Retire IdP management without promoting anyone to platform administrator.
            UPDATE users SET permissions = array_remove(permissions, 'management:idp')
            WHERE 'management:idp' = ANY(permissions);
            "#,
        ).await?;
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .get_connection()
            .execute_unprepared("UPDATE configs SET data = data #- '{auth,basic_grant_policy}'")
            .await?;
        Ok(())
    }
}
