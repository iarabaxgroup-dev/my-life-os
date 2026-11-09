import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import EmbeddedPostgres from "embedded-postgres";
import { describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const prismaBin = path.resolve("node_modules/.bin/prisma");
const USER_ID = "018f3a3e-7c2a-7b2a-8f2a-000000000001";
const SPACE_ID = "018f3a3e-7c2a-7b2a-8f2a-000000000002";
const LEGACY_HASH = "hash-fijo-anterior-no-es-una-contraseña";

function freePort(): Promise<number> {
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

function executeSql(url: string, file: string) {
  execFileSync(prismaBin, ["db", "execute", "--file", file, "--url", url], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
}

describe("migración passwordNormalization (D-033)", () => {
  it("añade la marca sin reescribir el hash ni las relaciones, y el default es raw", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mylifeos-mig-"));
    const port = await freePort();
    const pg = new EmbeddedPostgres({
      databaseDir: dir,
      port,
      user: "mig",
      password: "mig",
      authMethod: "scram-sha-256",
      persistent: false,
      autoRehydrateSymlinks: true,
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase("mig");
    const url = `postgresql://mig:mig@127.0.0.1:${port}/mig`;
    const prisma = new PrismaClient({ datasourceUrl: url });
    try {
      executeSql(url, "prisma/migrations/20261102153043_init/migration.sql");
      executeSql(url, "prisma/migrations/20261102170000_accent_color_key/migration.sql");
      await prisma.$executeRaw`
        INSERT INTO "User" (id, email, "passwordHash", "displayName", "updatedAt")
        VALUES (${USER_ID}::uuid, 'legacy@example.test', ${LEGACY_HASH}, 'Legacy', NOW())
      `;
      await prisma.$executeRaw`
        INSERT INTO "Space" (id, name, type, "ownerId", "updatedAt")
        VALUES (${SPACE_ID}::uuid, 'Personal', 'personal'::"SpaceType", ${USER_ID}::uuid, NOW())
      `;
      executeSql(url, "prisma/migrations/20261109143000_password_normalization/migration.sql");

      const row = await prisma.user.findUniqueOrThrow({ where: { id: USER_ID } });
      expect(row.passwordHash).toBe(LEGACY_HASH);
      expect(row.passwordNormalization).toBe("raw");
      const space = await prisma.space.findUniqueOrThrow({ where: { id: SPACE_ID } });
      expect(space.ownerId).toBe(USER_ID);
      expect(space.name).toBe("Personal");
    } finally {
      await prisma.$disconnect();
      await pg.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("prisma migrate deploy por segunda vez conserva hash y marca", async () => {
    const db: TestDatabase = await startTestDatabase();
    const prisma = new PrismaClient({ datasourceUrl: db.url });
    try {
      execFileSync(prismaBin, ["migrate", "deploy"], {
        env: { ...process.env, DATABASE_URL: db.url },
        stdio: "pipe",
      });
      await prisma.user.create({
        data: {
          email: "keep@example.test",
          passwordHash: LEGACY_HASH,
          displayName: "Keep",
          passwordNormalization: "nfc",
        },
      });
      execFileSync(prismaBin, ["migrate", "deploy"], {
        env: { ...process.env, DATABASE_URL: db.url },
        stdio: "pipe",
      });
      const row = await prisma.user.findUniqueOrThrow({ where: { email: "keep@example.test" } });
      expect(row.passwordHash).toBe(LEGACY_HASH);
      expect(row.passwordNormalization).toBe("nfc");
      const again = await prisma.$queryRaw<Array<{ passwordNormalization: string }>>`
        INSERT INTO "User" (id, email, "passwordHash", "displayName", "updatedAt")
        VALUES (gen_random_uuid(), 'default@example.test', ${LEGACY_HASH}, 'Def', NOW())
        RETURNING "passwordNormalization"::text AS "passwordNormalization"
      `;
      expect(again[0]?.passwordNormalization).toBe("raw");
    } finally {
      await prisma.$disconnect();
      await db.stop();
    }
  }, 120_000);
});
