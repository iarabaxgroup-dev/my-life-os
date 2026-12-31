-- F3-06: Objetivos (Goal + GoalLink)
CREATE TABLE "Goal" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(1000) NOT NULL DEFAULT '',
    "targetDate" VARCHAR(10),
    "status" VARCHAR(24) NOT NULL DEFAULT 'active',
    "progressMode" VARCHAR(16) NOT NULL DEFAULT 'MANUAL',
    "manualProgress" INTEGER NOT NULL DEFAULT 0,
    "categoryId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Goal_manualProgress_range" CHECK ("manualProgress" >= 0 AND "manualProgress" <= 100),
    CONSTRAINT "Goal_progressMode_valid" CHECK ("progressMode" IN ('MANUAL', 'AUTO')),
    CONSTRAINT "Goal_status_valid" CHECK ("status" IN ('active', 'completed', 'paused', 'archived')),
    CONSTRAINT "Goal_targetDate_format" CHECK ("targetDate" IS NULL OR "targetDate" ~ '^\d{4}-\d{2}-\d{2}$')
);

CREATE TABLE "GoalLink" (
    "id" UUID NOT NULL,
    "goalId" UUID NOT NULL,
    "entityType" VARCHAR(24) NOT NULL,
    "entityId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoalLink_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GoalLink_entityType_valid" CHECK ("entityType" IN ('task', 'project'))
);

CREATE INDEX "Goal_spaceId_deletedAt_status_idx" ON "Goal"("spaceId", "deletedAt", "status");
CREATE INDEX "Goal_spaceId_categoryId_idx" ON "Goal"("spaceId", "categoryId");

CREATE UNIQUE INDEX "GoalLink_goalId_entityType_entityId_key" ON "GoalLink"("goalId", "entityType", "entityId");
CREATE INDEX "GoalLink_entityType_entityId_idx" ON "GoalLink"("entityType", "entityId");

ALTER TABLE "Goal" ADD CONSTRAINT "Goal_spaceId_fkey"
    FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Goal" ADD CONSTRAINT "Goal_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "GoalLink" ADD CONSTRAINT "GoalLink_goalId_fkey"
    FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
