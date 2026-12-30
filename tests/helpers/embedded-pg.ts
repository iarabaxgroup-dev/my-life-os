import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      const port = typeof address === "object" && address ? address.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

export interface TestDatabase {
  /** Conexión de propietario/migración (solo migraciones y limpieza de tests). */
  url: string;
  /** Conexión del rol de aplicación `mylifeos_app` sin UPDATE/DELETE sobre `AuditLog` (F1-16). */
  appUrl: string;
  stop: () => Promise<void>;
}

/** Arranca un PostgreSQL 18 efímero (D-018) y aplica las migraciones con `migrate deploy`. */
export async function startTestDatabase(): Promise<TestDatabase> {
  const dir = mkdtempSync(path.join(tmpdir(), "mylifeos-pg-"));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: "test",
    password: "test",
    authMethod: "scram-sha-256",
    persistent: false,
    autoRehydrateSymlinks: true,
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("mylifeos_test");
  const url = `postgresql://test:test@127.0.0.1:${port}/mylifeos_test`;

  execFileSync(path.resolve("node_modules/.bin/prisma"), ["migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });

  const appPassword = "test_app_role_pw";
  execFileSync(process.execPath, [path.resolve("scripts/ensure-app-role.mjs")], {
    env: { ...process.env, DATABASE_URL: url, POSTGRES_APP_PASSWORD: appPassword },
    stdio: "pipe",
  });
  const appUrl = `postgresql://mylifeos_app:${appPassword}@127.0.0.1:${port}/mylifeos_test`;

  return {
    url,
    appUrl,
    stop: async () => {
      await pg.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
