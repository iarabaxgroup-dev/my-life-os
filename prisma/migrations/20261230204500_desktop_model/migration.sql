-- F2-02: Modelo Desktop (DSK-1..DSK-3) y FK de UserPreference.startDesktopId

CREATE TABLE "Desktop" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "spaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "background" JSONB NOT NULL DEFAULT '{}',
    "layoutVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Desktop_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Desktop_position_non_negative" CHECK ("position" >= 0),
    CONSTRAINT "Desktop_layoutVersion_positive" CHECK ("layoutVersion" >= 1)
);

CREATE INDEX "Desktop_userId_deletedAt_position_idx" ON "Desktop"("userId", "deletedAt", "position");
CREATE INDEX "Desktop_spaceId_deletedAt_idx" ON "Desktop"("spaceId", "deletedAt");

-- Como máximo un escritorio activo marcado como inicio por usuario.
CREATE UNIQUE INDEX "Desktop_one_default_per_user"
    ON "Desktop"("userId")
    WHERE "isDefault" = true AND "deletedAt" IS NULL;

ALTER TABLE "Desktop"
    ADD CONSTRAINT "Desktop_spaceId_fkey"
    FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Desktop"
    ADD CONSTRAINT "Desktop_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Limpia posibles referencias huérfanas antes de activar la FK de UserPreference.startDesktopId.
UPDATE "UserPreference" SET "startDesktopId" = NULL WHERE "startDesktopId" IS NOT NULL;

ALTER TABLE "UserPreference"
    ADD CONSTRAINT "UserPreference_startDesktopId_fkey"
    FOREIGN KEY ("startDesktopId") REFERENCES "Desktop"("id") ON DELETE SET NULL ON UPDATE CASCADE;
