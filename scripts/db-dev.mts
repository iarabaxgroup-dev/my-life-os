/**
 * PostgreSQL 18 local sin Docker (D-018) con embedded-postgres.
 * Uso: `pnpm db:dev` (Ctrl+C para parar). Datos en ./data/pg (gitignored).
 * Credenciales solo locales: se leen de variables de entorno, con valores de desarrollo.
 */
import { existsSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const port = Number(process.env.PGDEV_PORT ?? 5433);
const user = process.env.PGDEV_USER ?? "mylifeos";
const password = process.env.PGDEV_PASSWORD ?? "dev-only";
const database = process.env.PGDEV_DB ?? "mylifeos";
const databaseDir = process.env.PGDEV_DIR ?? "./data/pg";

const pg = new EmbeddedPostgres({
  databaseDir,
  port,
  user,
  password,
  authMethod: "scram-sha-256",
  persistent: true,
  // Recrea los enlaces simbólicos del binario en tiempo de ejecución, así no hace falta
  // permitir el postinstall de @embedded-postgres/* en onlyBuiltDependencies (D-019).
  autoRehydrateSymlinks: true,
  onLog: () => {},
});

// Ruta local elegida por quien ejecuta el script de desarrollo, no entrada de usuarios.
// eslint-disable-next-line security/detect-non-literal-fs-filename
if (!existsSync(`${databaseDir}/PG_VERSION`)) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase(database);
} catch {
  // ya existe
}
const url = `postgresql://${user}:${encodeURIComponent(password)}@127.0.0.1:${port}/${database}`;
// Solo se muestra la contraseña si es la de desarrollo por defecto; si viene de PGDEV_PASSWORD
// se oculta para no dejarla en la terminal ni en logs.
const shown = process.env.PGDEV_PASSWORD
  ? url.replace(`:${encodeURIComponent(password)}@`, ":****@")
  : url;
console.log(`PostgreSQL listo. Exporta:\n  DATABASE_URL=${shown}`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
