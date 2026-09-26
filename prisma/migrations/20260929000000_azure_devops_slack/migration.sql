-- AlterEnum
ALTER TYPE "integration_provider" ADD VALUE 'azure_devops';

-- AlterEnum
ALTER TYPE "ticket_source" ADD VALUE 'azure_devops';

-- AlterTable
ALTER TABLE "integrations" ADD COLUMN     "external_account" TEXT;

-- CreateTable
CREATE TABLE "slack_integrations" (
    "id" UUID NOT NULL,
    "webhook_url_encrypted" TEXT NOT NULL,
    "webhook_hint" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_delivered_at" TIMESTAMPTZ,
    "last_delivery_error" TEXT,

    CONSTRAINT "slack_integrations_pkey" PRIMARY KEY ("id")
);
