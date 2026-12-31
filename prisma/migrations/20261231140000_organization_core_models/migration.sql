-- F3-01: Modelos base de Organización (Category, Tag, Project) con TIMESTAMPTZ(3)
CREATE TABLE "Category" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "spaceId" UUID NOT NULL,
    "module" VARCHAR(32) NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "color" VARCHAR(16) NOT NULL DEFAULT '#3b82f6',
    "icon" VARCHAR(32) NOT NULL DEFAULT 'folder',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Category_module_check" CHECK ("module" IN ('tasks', 'calendar', 'habits', 'goals', 'notes', 'finance', 'general'))
);

CREATE UNIQUE INDEX "Category_spaceId_module_name_key" ON "Category"("spaceId", "module", "name");
CREATE INDEX "Category_spaceId_module_idx" ON "Category"("spaceId", "module");

ALTER TABLE "Category" ADD CONSTRAINT "Category_spaceId_fkey"
  FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Tag" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "spaceId" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Tag_spaceId_name_key" ON "Tag"("spaceId", "name");
CREATE INDEX "Tag_spaceId_idx" ON "Tag"("spaceId");

ALTER TABLE "Tag" ADD CONSTRAINT "Tag_spaceId_fkey"
  FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Project" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "spaceId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500) NOT NULL DEFAULT '',
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "color" VARCHAR(16) NOT NULL DEFAULT '#6366f1',
    "dueDate" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Project_status_check" CHECK ("status" IN ('active', 'paused', 'completed', 'archived'))
);

CREATE INDEX "Project_spaceId_deletedAt_status_idx" ON "Project"("spaceId", "deletedAt", "status");

ALTER TABLE "Project" ADD CONSTRAINT "Project_spaceId_fkey"
  FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;
