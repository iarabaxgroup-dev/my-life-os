-- F3-02: Tareas y subtareas (Task + TaskTag) con TIMESTAMPTZ(3)
CREATE TABLE "Task" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "spaceId" UUID NOT NULL,
    "projectId" UUID,
    "parentId" UUID,
    "categoryId" UUID,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(2000) NOT NULL DEFAULT '',
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "priority" INTEGER NOT NULL DEFAULT 3,
    "dueAt" TIMESTAMPTZ(3),
    "startAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Task_status_check" CHECK ("status" IN ('pending', 'in_progress', 'completed', 'cancelled')),
    CONSTRAINT "Task_priority_check" CHECK ("priority" BETWEEN 1 AND 4)
);

CREATE INDEX "Task_spaceId_deletedAt_status_idx" ON "Task"("spaceId", "deletedAt", "status");
CREATE INDEX "Task_spaceId_projectId_idx" ON "Task"("spaceId", "projectId");
CREATE INDEX "Task_spaceId_parentId_idx" ON "Task"("spaceId", "parentId");
CREATE INDEX "Task_spaceId_dueAt_idx" ON "Task"("spaceId", "dueAt");

ALTER TABLE "Task" ADD CONSTRAINT "Task_spaceId_fkey"
  FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_parentId_fkey"
  FOREIGN KEY ("parentId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_categoryId_fkey"
  FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "TaskTag" (
    "taskId" UUID NOT NULL,
    "tagId" UUID NOT NULL,

    CONSTRAINT "TaskTag_pkey" PRIMARY KEY ("taskId", "tagId")
);

CREATE INDEX "TaskTag_tagId_idx" ON "TaskTag"("tagId");

ALTER TABLE "TaskTag" ADD CONSTRAINT "TaskTag_taskId_fkey"
  FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TaskTag" ADD CONSTRAINT "TaskTag_tagId_fkey"
  FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;
