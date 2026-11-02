import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/core/errors";
import { createLogger } from "@/core/logger";
import { verifyPassword } from "@/server/auth/password";
import { registerFirstUser } from "@/server/auth/register";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

let db: TestDatabase;
let prisma: PrismaClient;
const lines: string[] = [];
const log = createLogger({ level: "debug", sink: (l) => lines.push(l) });

const PW = "fake-first-user-pass-01"; // valor de prueba

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  lines.length = 0;
  await prisma.$executeRawUnsafe(
    'TRUNCATE "AuditLog", "UserPreference", "SpaceMember", "Space", "User" CASCADE',
  );
});

const input = (n: number | string = 1) => ({
  email: `Owner${n}@Example.TEST`,
  password: `${PW}-${n}`,
  displayName: `Owner ${n}`,
});

describe("registro del primer usuario (F1-03)", () => {
  it("crea user admin + Space personal + SpaceMember owner + preferencias + auditoría en una transacción", async () => {
    const u = await registerFirstUser(prisma, input(), log);
    expect(u.email).toBe("owner1@example.test");

    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.instanceRole).toBe("admin");
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row.passwordHash).not.toContain(PW);
    expect(await verifyPassword(row.passwordHash, `${PW}-1`)).toBe(true);

    const spaces = await prisma.space.findMany({ where: { ownerId: u.id } });
    expect(spaces).toHaveLength(1);
    expect(spaces[0]).toMatchObject({ id: u.spaceId, type: "personal" });
    expect(
      await prisma.spaceMember.findUnique({
        where: { spaceId_userId: { spaceId: u.spaceId, userId: u.id } },
      }),
    ).toMatchObject({ role: "owner" });
    expect(await prisma.userPreference.findUnique({ where: { userId: u.id } })).toMatchObject({
      theme: "system",
      accentColor: "indigo",
      maxDesktops: 3,
    });
    const audit = await prisma.auditLog.findMany({ where: { userId: u.id } });
    expect(audit.map((a) => a.action)).toEqual(["auth.register"]);
    expect(JSON.stringify(audit)).not.toContain(PW);
  });

  it("segundo registro sin invitación → 403, y no crea nada", async () => {
    await registerFirstUser(prisma, input(1), log);
    await expect(registerFirstUser(prisma, input(2), log)).rejects.toBeInstanceOf(ForbiddenError);
    // mismo correo: mismo 403 y mismo mensaje (sin enumeración)
    const e1 = await registerFirstUser(prisma, input(1), log).catch((e: Error) => e.message);
    const e2 = await registerFirstUser(prisma, input(3), log).catch((e: Error) => e.message);
    expect(e1).toBe(e2);
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.space.count()).toBe(1);
  });

  it("con invitationToken (aún sin F1-09) → 403, también como primer usuario", async () => {
    await expect(
      registerFirstUser(prisma, { ...input(), invitationToken: "fake-invite" }, log),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(await prisma.user.count()).toBe(0);
  });

  it("un usuario borrado lógicamente también cierra el registro", async () => {
    await registerFirstUser(prisma, input(1), log);
    await prisma.user.updateMany({ data: { deletedAt: new Date() } });
    await expect(registerFirstUser(prisma, input(2), log)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("carrera: 8 registros simultáneos → exactamente 1 éxito y 7 × 403", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => registerFirstUser(prisma, input(`race${i}`), log)),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const ko = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(ko).toHaveLength(7);
    for (const r of ko) expect(r.reason).toBeInstanceOf(ForbiddenError);
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.space.count()).toBe(1);
    expect(await prisma.userPreference.count()).toBe(1);
  }, 60_000);

  it("entrada no válida → 400 sin tocar la BD", async () => {
    await expect(
      registerFirstUser(prisma, { email: "x", password: "corta", displayName: "" }, log),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await prisma.user.count()).toBe(0);
  });

  it("los logs nunca contienen la contraseña ni el correo", async () => {
    await registerFirstUser(prisma, input(1), log);
    await registerFirstUser(prisma, input(2), log).catch(() => {});
    const all = lines.join("\n");
    expect(lines.length).toBeGreaterThan(0);
    expect(all).not.toContain(PW);
    expect(all.toLowerCase()).not.toContain("owner1@example.test");
  });
});
