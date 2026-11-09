-- D-033. Columna aditiva: las filas ya creadas quedan en `raw` y no se toca passwordHash.
CREATE TYPE "PasswordNormalization" AS ENUM ('raw', 'nfc');

ALTER TABLE "User" ADD COLUMN "passwordNormalization" "PasswordNormalization" NOT NULL DEFAULT 'raw';
