-- F2-09: Instantáneas e historial de escritorios (máx. 20 por escritorio).
-- El rol no propietario mylifeos_app hereda SELECT, INSERT, UPDATE, DELETE sobre
-- esta tabla gracias a ALTER DEFAULT PRIVILEGES (migración 20261230195500).

CREATE TABLE "DesktopSnapshot" (
    "id" UUID NOT NULL,
    "desktopId" UUID NOT NULL,
    "data" JSONB NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesktopSnapshot_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DesktopSnapshot_reason_check" CHECK ("reason" IN ('manual', 'pre_restore', 'pre_delete', 'auto'))
);

CREATE INDEX "DesktopSnapshot_desktopId_createdAt_idx" ON "DesktopSnapshot"("desktopId", "createdAt");

ALTER TABLE "DesktopSnapshot" ADD CONSTRAINT "DesktopSnapshot_desktopId_fkey"
  FOREIGN KEY ("desktopId") REFERENCES "Desktop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
