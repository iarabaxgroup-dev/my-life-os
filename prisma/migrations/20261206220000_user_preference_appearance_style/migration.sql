-- F1-12 / D-039: estilo de apariencia. Migración aditiva: las filas existentes quedan en 'standard'.
CREATE TYPE "AppearanceStyle" AS ENUM ('standard', 'liquidGlass');

ALTER TABLE "UserPreference" ADD COLUMN "appearanceStyle" "AppearanceStyle" NOT NULL DEFAULT 'standard';
ALTER TABLE "UserPreference" ADD COLUMN "reducedTransparency" BOOLEAN NOT NULL DEFAULT false;
