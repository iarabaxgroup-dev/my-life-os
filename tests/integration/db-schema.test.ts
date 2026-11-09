import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toHttpError } from "@/core/errors";
import { DEMO_EMAIL, seed } from "../../prisma/seed";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

let db: TestDatabase;
let prisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.stop();
});

async function makeUser(email: string) {
  return prisma.user.create({ data: { email, passwordHash: "x", displayName: email } });
}

function code(error: unknown): string | undefined {
  return error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
}

describe("migración inicial (F1-01)", () => {
  it("migrate deploy deja creadas todas las tablas de Fase 1", async () => {
    const rows = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`;
    const tables = rows.map((r) => r.table_name);
    for (const t of [
      "User",
      "Session",
      "RecoveryCode",
      "Invitation",
      "Space",
      "SpaceMember",
      "UserPreference",
      "AuditLog",
      "RateLimit",
      "FileObject",
      "Notification",
      "NotificationPreference",
    ]) {
      expect(tables).toContain(t);
    }
  });

  it("email único sin distinguir mayúsculas (citext)", async () => {
    await makeUser("ana@example.invalid");
    await expect(makeUser("ANA@Example.invalid")).rejects.toSatisfy((e) => code(e) === "P2002");
  });

  it("ids uuid v7", async () => {
    const u = await makeUser("v7@example.invalid");
    expect(u.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("solo un Space personal por usuario, pero varios compartidos", async () => {
    const u = await makeUser("spaces@example.invalid");
    await prisma.space.create({ data: { name: "P", type: "personal", ownerId: u.id } });
    await expect(
      prisma.space.create({ data: { name: "P2", type: "personal", ownerId: u.id } }),
    ).rejects.toSatisfy((e) => code(e) === "P2002");
    await prisma.space.create({ data: { name: "S1", type: "shared", ownerId: u.id } });
    await prisma.space.create({ data: { name: "S2", type: "shared", ownerId: u.id } });
  });

  it("maxDesktops fuera de 1..10 lo rechaza la BD (CHECK)", async () => {
    const u = await makeUser("prefs@example.invalid");
    await expect(
      prisma.userPreference.create({ data: { userId: u.id, maxDesktops: 11 } }),
    ).rejects.toThrow();
    await expect(
      prisma.userPreference.create({ data: { userId: u.id, maxDesktops: 0 } }),
    ).rejects.toThrow();
    const ok = await prisma.userPreference.create({ data: { userId: u.id } });
    expect(ok.maxDesktops).toBe(3);
  });

  it("tokenHash de sesión único", async () => {
    const u = await makeUser("sess@example.invalid");
    const expiresAt = new Date(Date.now() + 86_400_000);
    await prisma.session.create({ data: { userId: u.id, tokenHash: "h1", expiresAt } });
    await expect(
      prisma.session.create({ data: { userId: u.id, tokenHash: "h1", expiresAt } }),
    ).rejects.toSatisfy((e) => code(e) === "P2002");
  });

  it("borrar un Space borra en cascada sus datos (D-005) y conserva la auditoría", async () => {
    const u = await makeUser("cascade@example.invalid");
    const space = await prisma.space.create({
      data: { name: "C", type: "shared", ownerId: u.id },
    });
    await prisma.spaceMember.create({ data: { spaceId: space.id, userId: u.id, role: "owner" } });
    await prisma.fileObject.create({
      data: {
        spaceId: space.id,
        uploaderId: u.id,
        storageKey: `k-${space.id}`,
        originalName: "a.png",
        mimeType: "image/png",
        sizeBytes: 10n,
        sha256: "0".repeat(64),
        kind: "image",
      },
    });
    await prisma.notification.create({
      data: { userId: u.id, spaceId: space.id, type: "t", title: "x", dedupeKey: `d-${space.id}` },
    });
    const log = await prisma.auditLog.create({
      data: { userId: u.id, spaceId: space.id, action: "space.create" },
    });

    await prisma.space.delete({ where: { id: space.id } });

    expect(await prisma.spaceMember.count({ where: { spaceId: space.id } })).toBe(0);
    expect(await prisma.fileObject.count({ where: { spaceId: space.id } })).toBe(0);
    expect(await prisma.notification.count({ where: { spaceId: space.id } })).toBe(0);
    const kept = await prisma.auditLog.findUnique({ where: { id: log.id } });
    expect(kept?.spaceId).toBeNull();
  });

  it("D-029: no se puede borrar a un usuario que es propietario de un Space con otros miembros", async () => {
    const owner = await makeUser("owner-shared@example.invalid");
    const other = await makeUser("member-shared@example.invalid");
    const shared = await prisma.space.create({
      data: { name: "Compartido", type: "shared", ownerId: owner.id },
    });
    await prisma.spaceMember.createMany({
      data: [
        { spaceId: shared.id, userId: owner.id, role: "owner" },
        { spaceId: shared.id, userId: other.id, role: "editor" },
      ],
    });
    await prisma.session.create({
      data: { userId: owner.id, tokenHash: `t-${owner.id}`, expiresAt: new Date() },
    });

    // ON DELETE RESTRICT da `23001 restrict_violation` en PostgreSQL. Prisma 6 no lo traduce
    // a P2003 (solo 23503), así que llega como PrismaClientUnknownRequestError.
    let caught: unknown;
    try {
      await prisma.user.delete({ where: { id: owner.id } });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Prisma.PrismaClientUnknownRequestError);
    expect((caught as Error).message).toContain('code: "23001"');
    expect((caught as Error).message).toContain("Space_ownerId_fkey");
    const http = toHttpError(caught);
    expect(http.status).toBe(409);
    expect(http.body.error.code).toBe("CONFLICT");
    expect(JSON.stringify(http.body)).not.toMatch(
      /23001|Space_ownerId|restrict_violation|postgres/i,
    );

    const ownerRaw = await makeUser("owner-raw@example.invalid");
    const otherRaw = await makeUser("member-raw@example.invalid");
    const sharedRaw = await prisma.space.create({
      data: { name: "Compartido raw", type: "shared", ownerId: ownerRaw.id },
    });
    await prisma.spaceMember.create({
      data: { spaceId: sharedRaw.id, userId: otherRaw.id, role: "editor" },
    });
    let rawCaught: unknown;
    try {
      await prisma.$executeRaw`DELETE FROM "User" WHERE id = ${ownerRaw.id}::uuid`;
    } catch (err) {
      rawCaught = err;
    }
    expect(rawCaught).toMatchObject({ code: "P2010", meta: { code: "23001" } });
    const rawHttp = toHttpError(rawCaught);
    expect(rawHttp.status).toBe(409);
    expect(rawHttp.body.error.code).toBe("CONFLICT");
    expect(JSON.stringify(rawHttp.body)).not.toMatch(/23001|P2010|User|restrict/i);
    expect(await prisma.user.count({ where: { id: ownerRaw.id } })).toBe(1);

    const dupEmail = `dup-${ownerRaw.id}@example.invalid`;
    await prisma.$executeRaw`
      INSERT INTO "User" (id, email, "passwordHash", "displayName", "updatedAt")
      VALUES (gen_random_uuid(), ${dupEmail}, 'x', 'N', NOW())
    `;
    let dupCaught: unknown;
    try {
      await prisma.$executeRaw`
        INSERT INTO "User" (id, email, "passwordHash", "displayName", "updatedAt")
        VALUES (gen_random_uuid(), ${dupEmail}, 'x', 'N', NOW())
      `;
    } catch (err) {
      dupCaught = err;
    }
    expect(dupCaught).toMatchObject({ code: "P2010" });
    expect((dupCaught as { meta?: { code?: string } }).meta?.code).not.toBe("23001");
    const dupHttp = toHttpError(dupCaught);
    expect(dupHttp.status).toBe(500);
    expect(JSON.stringify(dupHttp.body)).not.toMatch(/23505|P2010|duplicate|example.invalid/i);

    // No se ha borrado nada: ni el usuario, ni el Space, ni sus miembros, ni las sesiones.
    expect(await prisma.user.count({ where: { id: owner.id } })).toBe(1);
    expect(await prisma.space.count({ where: { id: shared.id } })).toBe(1);
    expect(await prisma.spaceMember.count({ where: { spaceId: shared.id } })).toBe(2);
    expect(await prisma.session.count({ where: { userId: owner.id } })).toBe(1);
  });

  it("D-029: borrar el Space personal y luego al usuario en una transacción funciona", async () => {
    const u = await makeUser("gone@example.invalid");
    const personal = await prisma.space.create({
      data: { name: "P", type: "personal", ownerId: u.id },
    });
    await prisma.spaceMember.create({
      data: { spaceId: personal.id, userId: u.id, role: "owner" },
    });
    await prisma.session.create({
      data: { userId: u.id, tokenHash: `t-${u.id}`, expiresAt: new Date() },
    });

    await prisma.$transaction([
      prisma.space.deleteMany({ where: { ownerId: u.id, type: "personal" } }),
      prisma.user.delete({ where: { id: u.id } }),
    ]);

    expect(await prisma.user.count({ where: { id: u.id } })).toBe(0);
    expect(await prisma.space.count({ where: { ownerId: u.id } })).toBe(0);
    expect(await prisma.spaceMember.count({ where: { spaceId: personal.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(0);
  });

  it("la FK Space.ownerId es ON DELETE RESTRICT en la BD", async () => {
    const rows = await prisma.$queryRaw<{ confdeltype: string }[]>`
      SELECT confdeltype::text FROM pg_constraint WHERE conname = 'Space_ownerId_fkey'`;
    expect(rows).toEqual([{ confdeltype: "r" }]);
  });

  it("dedupeKey es único por usuario, no en toda la BD", async () => {
    const a = await makeUser("dedupe-a@example.invalid");
    const b = await makeUser("dedupe-b@example.invalid");
    const sa = await prisma.space.create({ data: { name: "A", type: "personal", ownerId: a.id } });
    const sb = await prisma.space.create({ data: { name: "B", type: "personal", ownerId: b.id } });
    const n = (userId: string, spaceId: string) =>
      prisma.notification.create({
        data: { userId, spaceId, type: "t", title: "x", dedupeKey: "task-due:1" },
      });
    await n(a.id, sa.id);
    await n(b.id, sb.id);
    await expect(n(a.id, sa.id)).rejects.toSatisfy((e) => code(e) === "P2002");
  });

  it("PostgreSQL embebido guarda la contraseña con scram-sha-256", async () => {
    const rows = await prisma.$queryRaw<{ scram: boolean }[]>`
      SELECT rolpassword LIKE 'SCRAM-SHA-256$%' AS scram FROM pg_authid WHERE rolname = 'test'`;
    expect(rows).toEqual([{ scram: true }]);
  });

  it("FK: no se puede crear un FileObject en un Space inexistente", async () => {
    await expect(
      prisma.fileObject.create({
        data: {
          spaceId: "01900000-0000-7000-8000-000000000000",
          storageKey: "orphan",
          originalName: "a",
          mimeType: "text/plain",
          sizeBytes: 1n,
          sha256: "0".repeat(64),
          kind: "document",
        },
      }),
    ).rejects.toSatisfy((e) => code(e) === "P2003");
  });

  it("el seed es idempotente", async () => {
    await seed(prisma);
    await seed(prisma);
    const users = await prisma.user.findMany({ where: { email: DEMO_EMAIL } });
    expect(users).toHaveLength(1);
    const userId = users[0]!.id;
    expect(await prisma.space.count({ where: { ownerId: userId } })).toBe(1);
    expect(await prisma.spaceMember.count({ where: { userId } })).toBe(1);
    expect(await prisma.userPreference.count({ where: { userId } })).toBe(1);
  });
});
