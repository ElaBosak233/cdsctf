//! Grant bulletin and note management to existing full administrators.

use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .get_connection()
            .execute_unprepared(
                r#"
                UPDATE users
                SET permissions = permissions || ARRAY(
                    SELECT permission
                    FROM unnest(ARRAY['management:bulletin', 'management:note']) AS grants(permission)
                    WHERE NOT (permission = ANY(users.permissions))
                )
                WHERE permissions @> ARRAY[
                    'management:config', 'management:cluster', 'management:challenge',
                    'management:game', 'management:user'
                ]::text[]
                  AND NOT (permissions @> ARRAY['management:bulletin', 'management:note']::text[]);
                "#,
            )
            .await?;
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        // Older servers cannot deserialize either permission.
        manager
            .get_connection()
            .execute_unprepared(
                r#"
                UPDATE users
                SET permissions = array_remove(
                    array_remove(permissions, 'management:bulletin'), 'management:note'
                )
                WHERE permissions && ARRAY['management:bulletin', 'management:note']::text[];
                "#,
            )
            .await?;
        Ok(())
    }
}
