-- CreateEnum
CREATE TYPE "alert_severity" AS ENUM ('critical', 'warning');

-- CreateTable
CREATE TABLE "alerts" (
    "id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "trend_type" TEXT NOT NULL,
    "severity" "alert_severity" NOT NULL,
    "label" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMPTZ,
    "acknowledged_by" TEXT,
    "resolved_at" TIMESTAMPTZ,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alerts_team_id_trend_type_idx" ON "alerts"("team_id", "trend_type");

-- CreateIndex
CREATE INDEX "alerts_acknowledged_at_resolved_at_created_at_idx" ON "alerts"("acknowledged_at", "resolved_at", "created_at");

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
