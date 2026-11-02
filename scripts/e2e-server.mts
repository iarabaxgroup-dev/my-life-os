/**
 * Servidor para Playwright: PostgreSQL 18 efímero (embedded-postgres, D-018) con las
 * migraciones aplicadas + `next dev` apuntando a él. La BD se borra al terminar.
 * Credenciales solo locales y de prueba.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const port = Number(process.env.E2E_PG_PORT ?? 54329);
const appPort = process.env.E2E_APP_PORT ?? "3100";
const dir = mkdtempSync(path.join(tmpdir(), "mylifeos-e2e-pg-"));
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  port,
  user: "e2e",
  password: "e2e",
  authMethod: "scram-sha-256",
  persistent: false,
  autoRehydrateSymlinks: true,
  onLog: () => {},
});
await pg.initialise();
await pg.start();
await pg.createDatabase("mylifeos_e2e");
const url = `postgresql://e2e:e2e@127.0.0.1:${port}/mylifeos_e2e`;
execFileSync(path.resolve("node_modules/.bin/prisma"), ["migrate", "deploy"], {
  env: { ...process.env, DATABASE_URL: url },
  stdio: "inherit",
});

const next = spawn(
  path.resolve("node_modules/.bin/next"),
  ["dev", "-H", "127.0.0.1", "-p", appPort],
  { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" },
);

let stopping = false;
const stop = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  next.kill("SIGTERM");
  await pg.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
  process.exit(code);
};
next.on("exit", (c) => void stop(c ?? 0));
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
