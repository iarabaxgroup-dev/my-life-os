-- F2-04: Instancias de widgets sobre un escritorio (cuadrícula + modo edición).
-- El rol no propietario mylifeos_app hereda SELECT, INSERT, UPDATE, DELETE sobre
-- esta tabla gracias a ALTER DEFAULT PRIVILEGES (migración 20261230195500).

CREATE TABLE "WidgetInstance" (
    "id" UUID NOT NULL,
    "desktopId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "size" TEXT NOT NULL DEFAULT 'M',
    "layouts" JSONB NOT NULL DEFAULT '{}',
    "config" JSONB NOT NULL DEFAULT '{}',
    "appearance" JSONB NOT NULL DEFAULT '{}',
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WidgetInstance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WidgetInstance_size_check" CHECK ("size" IN ('S', 'M', 'L', 'XL'))
);

CREATE INDEX "WidgetInstance_desktopId_createdAt_idx" ON "WidgetInstance"("desktopId", "createdAt");

ALTER TABLE "WidgetInstance" ADD CONSTRAINT "WidgetInstance_desktopId_fkey"
  FOREIGN KEY ("desktopId") REFERENCES "Desktop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
