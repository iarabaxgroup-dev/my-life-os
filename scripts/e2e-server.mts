/**
 * Servidor para Playwright: PostgreSQL 18 efímero (embedded-postgres, D-018) con las
 * migraciones aplicadas + `next dev` apuntando a él. La BD se borra al terminar.
 * Credenciales solo locales y de prueba.
 *
 * D-032: el setupToken solo sale por stdout del servidor. Este script (solo e2e, nunca se
 * usa en producción) reenvía stdout y, cuando ve la línea del token, la guarda en un
 * archivo temporal que lee el spec. No hay ningún mecanismo dentro de la app para leerlo.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  { env: { ...process.env, DATABASE_URL: url }, stdio: ["inherit", "pipe", "inherit"] },
);

export const tokenFile = path.join(tmpdir(), `mylifeos-e2e-setup-token-${appPort}`);
rmSync(tokenFile, { force: true });
let buffered = "";
next.stdout.on("data", (chunk: Buffer) => {
  process.stdout.write(chunk);
  buffered += chunk.toString("utf8");
  const m = /\[MY LIFE OS\] SETUP_TOKEN[^:]*: ([A-Za-z0-9_-]+)/.exec(buffered);
  if (m?.[1]) {
    // Archivo temporal de una BD desechable; ruta fija del propio script.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    writeFileSync(tokenFile, m[1], { mode: 0o600 });
    buffered = "";
  } else if (buffered.length > 65536) buffered = buffered.slice(-4096);
});

let stopping = false;
const stop = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  next.kill("SIGTERM");
  await pg.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
  rmSync(tokenFile, { force: true });
  process.exit(code);
};
next.on("exit", (c) => void stop(c ?? 0));
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
