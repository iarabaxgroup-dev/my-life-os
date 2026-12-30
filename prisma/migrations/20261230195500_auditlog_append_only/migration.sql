-- F1-16 (D-028): rol de BD no propietario para la aplicación (`mylifeos_app`)
-- con permiso de solo inserción y lectura sobre "AuditLog" (sin UPDATE, DELETE ni TRUNCATE).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mylifeos_app') THEN
    CREATE ROLE mylifeos_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO mylifeos_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO mylifeos_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO mylifeos_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO mylifeos_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO mylifeos_app;

-- "AuditLog" es solo inserción para el rol de la aplicación (D-028).
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "AuditLog" FROM PUBLIC;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "AuditLog" FROM mylifeos_app;
GRANT SELECT, INSERT ON TABLE "AuditLog" TO mylifeos_app;

-- El rol de la app tampoco necesita escribir ni leer la tabla interna de migraciones.
DO $$
BEGIN
  IF to_regclass('public."_prisma_migrations"') IS NOT NULL THEN
    REVOKE ALL ON TABLE "_prisma_migrations" FROM mylifeos_app;
  END IF;
END
$$;
