-- F3-04: Modelo CalendarEvent (Calendario con recurrencias rrule, exdates, zona horaria IANA y enlace a tareas).
-- Privilegios DML sobre public.* heredados automáticamente por mylifeos_app vía ALTER DEFAULT PRIVILEGES.

CREATE TABLE "CalendarEvent" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(2000) NOT NULL DEFAULT '',
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "endAt" TIMESTAMPTZ(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "rrule" VARCHAR(256),
    "exdates" TIMESTAMPTZ(3)[] NOT NULL DEFAULT ARRAY[]::TIMESTAMPTZ(3)[],
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "categoryId" UUID,
    "color" VARCHAR(16),
    "taskId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CalendarEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CalendarEvent_endAt_gte_startAt_check" CHECK ("endAt" >= "startAt")
);

CREATE INDEX "CalendarEvent_spaceId_startAt_endAt_idx" ON "CalendarEvent"("spaceId", "startAt", "endAt");
CREATE INDEX "CalendarEvent_spaceId_deletedAt_startAt_idx" ON "CalendarEvent"("spaceId", "deletedAt", "startAt");
CREATE INDEX "CalendarEvent_spaceId_taskId_idx" ON "CalendarEvent"("spaceId", "taskId");

ALTER TABLE "CalendarEvent"
    ADD CONSTRAINT "CalendarEvent_spaceId_fkey"
    FOREIGN KEY ("spaceId") REFERENCES "Space"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CalendarEvent"
    ADD CONSTRAINT "CalendarEvent_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "Category"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CalendarEvent"
    ADD CONSTRAINT "CalendarEvent_taskId_fkey"
    FOREIGN KEY ("taskId") REFERENCES "Task"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
