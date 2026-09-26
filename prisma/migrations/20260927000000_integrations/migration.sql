-- CreateEnum
CREATE TYPE "ticket_source" AS ENUM ('csv', 'linear');

-- CreateEnum
CREATE TYPE "integration_provider" AS ENUM ('linear');

-- CreateEnum
CREATE TYPE "integration_status" AS ENUM ('pending', 'connected');

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN "source" "ticket_source" NOT NULL DEFAULT 'csv';

-- CreateTable
CREATE TABLE "integrations" (
    "id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "provider" "integration_provider" NOT NULL,
    "status" "integration_status" NOT NULL DEFAULT 'pending',
    "api_key_encrypted" TEXT NOT NULL,
    "external_team_id" TEXT,
    "external_team_name" TEXT,
    "last_synced_at" TIMESTAMPTZ,
    "last_sync_error" TEXT,
    "last_sync_stats" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "integrations_team_id_key" ON "integrations"("team_id");

-- AddForeignKey
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
