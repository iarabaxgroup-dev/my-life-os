import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

  it("borrar un usuario borra sus sesiones y sus Spaces", async () => {
    const u = await makeUser("gone@example.invalid");
    await prisma.space.create({ data: { name: "P", type: "personal", ownerId: u.id } });
    await prisma.session.create({
      data: { userId: u.id, tokenHash: `t-${u.id}`, expiresAt: new Date() },
    });
    await prisma.user.delete({ where: { id: u.id } });
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.space.count({ where: { ownerId: u.id } })).toBe(0);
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
