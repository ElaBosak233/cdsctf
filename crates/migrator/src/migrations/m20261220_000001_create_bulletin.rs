//! Site-wide Markdown bulletins, independent from game notices.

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
                CREATE TABLE "bulletins" (
                    "id" BIGSERIAL PRIMARY KEY,
                    "title" VARCHAR(200) NOT NULL,
                    "content" TEXT NOT NULL,
                    "cover_hash" VARCHAR(64),
                    "created_by" BIGINT REFERENCES "users" ("id") ON DELETE SET NULL,
                    "published" BOOLEAN NOT NULL DEFAULT FALSE,
                    "pinned_at" TIMESTAMPTZ,
                    "created_at" TIMESTAMPTZ NOT NULL,
                    "updated_at" TIMESTAMPTZ NOT NULL,
                    "updated_by" BIGINT REFERENCES "users" ("id") ON DELETE SET NULL,
                    CONSTRAINT "bulletins_pin_requires_publication"
                        CHECK ("pinned_at" IS NULL OR "published")
                );

                CREATE INDEX "idx_bulletins_published"
                    ON "bulletins" ("pinned_at" DESC NULLS LAST, "created_at" DESC, "id" DESC)
                    WHERE "published";
            "#,
            )
            .await?;
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .get_connection()
            .execute_unprepared(r#"DROP TABLE "bulletins""#)
            .await?;
        Ok(())
    }
}
