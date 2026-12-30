/**
 * F1-16 (D-028): habilita LOGIN y contraseña en el rol no propietario `mylifeos_app`
 * usando la conexión de migración/propietario (`DATABASE_URL`) y reaplica de forma
 * idempotente los permisos de solo inserción sobre `"AuditLog"`.
 *
 * Nunca imprime credenciales por salida estándar ni de error.
 */
import { PrismaClient } from "@prisma/client";

const appPassword = process.env.POSTGRES_APP_PASSWORD || process.env.POSTGRES_PASSWORD;
if (!appPassword) {
  process.stderr.write(
    `${JSON.stringify({ level: "error", event: "db.app_role.missing_password" })}\n`,
  );
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mylifeos_app') THEN
        CREATE ROLE mylifeos_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
      END IF;
    END
    $$;
  `);

  // Contraseña parametrizada con set_config local a la transacción + format(%L) (sin interpolación SQL).
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('mylifeos.app_pw', ${appPassword}, true)`;
    await tx.$executeRawUnsafe(`
      DO $do$
      BEGIN
        EXECUTE format(
          'ALTER ROLE mylifeos_app WITH LOGIN PASSWORD %L',
          current_setting('mylifeos.app_pw')
        );
      END
      $do$;
    `);
  });

  await prisma.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO mylifeos_app`);
  await prisma.$executeRawUnsafe(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO mylifeos_app`,
  );
  await prisma.$executeRawUnsafe(
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO mylifeos_app`,
  );
  await prisma.$executeRawUnsafe(`REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "AuditLog" FROM PUBLIC`);
  await prisma.$executeRawUnsafe(
    `REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "AuditLog" FROM mylifeos_app`,
  );
  await prisma.$executeRawUnsafe(`GRANT SELECT, INSERT ON TABLE "AuditLog" TO mylifeos_app`);
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF to_regclass('public."_prisma_migrations"') IS NOT NULL THEN
        REVOKE ALL ON TABLE "_prisma_migrations" FROM mylifeos_app;
      END IF;
    END
    $$;
  `);

  process.stdout.write(
    `${JSON.stringify({ level: "info", event: "db.app_role.configured", role: "mylifeos_app" })}\n`,
  );
} finally {
  await prisma.$disconnect();
}
