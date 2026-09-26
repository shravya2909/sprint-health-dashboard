-- CreateEnum
CREATE TYPE "goal_status" AS ENUM ('met', 'partially_met', 'not_met');

-- AlterTable
ALTER TABLE "sprints" ADD COLUMN "sprint_goal" TEXT,
ADD COLUMN "goal_met" "goal_status";
