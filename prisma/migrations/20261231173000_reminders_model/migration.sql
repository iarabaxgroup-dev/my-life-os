-- F3-03: Modelo Reminder (Recordatorios conectados al worker node-cron y centro de notificaciones).
-- Privilegios DML sobre public.* heredados automáticamente por mylifeos_app vía ALTER DEFAULT PRIVILEGES.

CREATE TABLE "Reminder" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "entityType" VARCHAR(24) NOT NULL DEFAULT 'custom',
    "entityId" UUID,
    "title" VARCHAR(160) NOT NULL,
    "remindAt" TIMESTAMPTZ(3) NOT NULL,
    "sentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Reminder_entityType_check" CHECK ("entityType" IN ('task', 'event', 'subscription', 'custom'))
);

CREATE INDEX "Reminder_sentAt_remindAt_idx" ON "Reminder"("sentAt", "remindAt");
CREATE INDEX "Reminder_spaceId_remindAt_idx" ON "Reminder"("spaceId", "remindAt");
CREATE INDEX "Reminder_spaceId_deletedAt_entityType_entityId_idx" ON "Reminder"("spaceId", "deletedAt", "entityType", "entityId");

ALTER TABLE "Reminder"
    ADD CONSTRAINT "Reminder_spaceId_fkey"
    FOREIGN KEY ("spaceId") REFERENCES "Space"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
