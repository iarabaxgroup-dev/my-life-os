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
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

// Contraseña sintética que el doble local marca como filtrada. No sale de esta máquina.
const BREACHED_FOR_TESTS = ["fake-breached-pass-01"];

function startPwnedStub(passwords: readonly string[]): Promise<{ url: string; close: () => void }> {
  const byPrefix = new Map<string, string[]>();
  for (const password of passwords) {
    const hex = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
    const prefix = hex.slice(0, 5);
    const list = byPrefix.get(prefix) ?? [];
    list.push(`${hex.slice(5)}:1`);
    byPrefix.set(prefix, list);
  }
  const server = createServer((req, res) => {
    const prefix = (req.url ?? "").split("/").pop()?.toUpperCase() ?? "";
    const lines = [...(byPrefix.get(prefix) ?? []), "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0"];
    res.writeHead(200, { "content-type": "text/plain" });
    res.end(lines.join("\r\n"));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({ url: `http://127.0.0.1:${port}/range`, close: () => server.close() });
    });
  });
}

const pwned = await startPwnedStub(BREACHED_FOR_TESTS);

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
const appRolePassword = "e2e_app_role_pw";
execFileSync(process.execPath, [path.resolve("scripts/ensure-app-role.mjs")], {
  env: { ...process.env, DATABASE_URL: url, POSTGRES_APP_PASSWORD: appRolePassword },
  stdio: "inherit",
});
const appUrl = `postgresql://mylifeos_app:${appRolePassword}@127.0.0.1:${port}/mylifeos_e2e`;

const production = process.env.E2E_PRODUCTION === "1";
const next = spawn(
  path.resolve("node_modules/.bin/next"),
  [production ? "start" : "dev", "-H", "127.0.0.1", "-p", appPort],
  {
    env: {
      ...process.env,
      DATABASE_URL: appUrl,
      // En producción el esquema solo admite el host oficial. Estas pruebas no registran.
      ...(production
        ? { NODE_ENV: "production" }
        : { NODE_ENV: "development", PWNED_RANGE_URL: pwned.url }),
    },
    stdio: ["inherit", "pipe", "inherit"],
  },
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
  pwned.close();
  await pg.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
  rmSync(tokenFile, { force: true });
  process.exit(code);
};
next.on("exit", (c) => void stop(c ?? 0));
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
