-- F3-05: Modelos Habit y HabitLog (Hábitos y cálculo de rachas).
-- Privilegios DML sobre public.* heredados automáticamente por mylifeos_app vía ALTER DEFAULT PRIVILEGES.

CREATE TABLE "Habit" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500) NOT NULL DEFAULT '',
    "frequency" JSONB NOT NULL,
    "targetPerPeriod" INTEGER NOT NULL DEFAULT 1,
    "startDate" VARCHAR(10) NOT NULL,
    "categoryId" UUID,
    "color" VARCHAR(16),
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Habit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Habit_targetPerPeriod_check" CHECK ("targetPerPeriod" >= 1),
    CONSTRAINT "Habit_startDate_format_check" CHECK ("startDate" ~ '^\d{4}-\d{2}-\d{2}$')
);

CREATE TABLE "HabitLog" (
    "id" UUID NOT NULL,
    "habitId" UUID NOT NULL,
    "date" VARCHAR(10) NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "HabitLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "HabitLog_value_check" CHECK ("value" >= 0),
    CONSTRAINT "HabitLog_date_format_check" CHECK ("date" ~ '^\d{4}-\d{2}-\d{2}$')
);

CREATE INDEX "Habit_spaceId_deletedAt_archivedAt_idx" ON "Habit"("spaceId", "deletedAt", "archivedAt");
CREATE UNIQUE INDEX "HabitLog_habitId_date_key" ON "HabitLog"("habitId", "date");
CREATE INDEX "HabitLog_habitId_date_idx" ON "HabitLog"("habitId", "date");

ALTER TABLE "Habit"
    ADD CONSTRAINT "Habit_spaceId_fkey"
    FOREIGN KEY ("spaceId") REFERENCES "Space"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Habit"
    ADD CONSTRAINT "Habit_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "Category"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "HabitLog"
    ADD CONSTRAINT "HabitLog_habitId_fkey"
    FOREIGN KEY ("habitId") REFERENCES "Habit"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
