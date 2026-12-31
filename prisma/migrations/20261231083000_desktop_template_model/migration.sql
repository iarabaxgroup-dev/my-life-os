-- F2-10: Plantillas de escritorio (de sistema con ownerId NULL y propias por usuario).
-- El rol no propietario mylifeos_app hereda SELECT, INSERT, UPDATE, DELETE sobre
-- esta tabla gracias a ALTER DEFAULT PRIVILEGES (migración 20261230195500).

CREATE TABLE "DesktopTemplate" (
    "id" UUID NOT NULL,
    "ownerId" UUID,
    "slug" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DesktopTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DesktopTemplate_slug_key" ON "DesktopTemplate"("slug");
CREATE INDEX "DesktopTemplate_ownerId_createdAt_idx" ON "DesktopTemplate"("ownerId", "createdAt");

ALTER TABLE "DesktopTemplate" ADD CONSTRAINT "DesktopTemplate_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ampliar CHECK de motivo de instantánea para registrar copias previas al aplicar una plantilla.
ALTER TABLE "DesktopSnapshot" DROP CONSTRAINT "DesktopSnapshot_reason_check";
ALTER TABLE "DesktopSnapshot" ADD CONSTRAINT "DesktopSnapshot_reason_check"
  CHECK ("reason" IN ('manual', 'pre_restore', 'pre_delete', 'pre_template', 'auto'));
