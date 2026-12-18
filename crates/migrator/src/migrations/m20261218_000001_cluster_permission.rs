//! Preserve cluster access for existing full administrators.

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
                SET permissions = array_append(permissions, 'management:cluster')
                WHERE permissions @> ARRAY[
                    'management:config', 'management:challenge', 'management:game', 'management:user'
                ]::text[]
                  AND NOT ('management:cluster' = ANY(permissions));
                "#,
            )
            .await?;
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        // The previous server cannot deserialize the new permission.
        manager
            .get_connection()
            .execute_unprepared(
                r#"
                UPDATE users SET permissions = array_remove(permissions, 'management:cluster')
                WHERE 'management:cluster' = ANY(permissions);
                "#,
            )
            .await?;
        Ok(())
    }
}
