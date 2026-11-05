import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RateLimitError, UnauthenticatedError } from "@/core/errors";
import { createLogger } from "@/core/logger";
import { INVALID_CREDENTIALS, loginUser } from "@/server/auth/login";
import { registerFirstUser } from "@/server/auth/register";
import { consumeRegisterAttempt, LOGIN_MAX_FAILURES } from "@/server/auth/rate-limit";
import { SetupTokenStore } from "@/server/auth/setup-token";
import { deleteSessionByToken, findSessionByToken, hashSessionToken } from "@/server/auth/session";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const PW = "fake-login-pass-0199";
const IP = "203.0.113.20";

let db: TestDatabase;
let prisma: PrismaClient;
const lines: string[] = [];
const log = createLogger({ level: "debug", sink: (l) => lines.push(l) });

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
    'TRUNCATE "AuditLog", "Session", "UserPreference", "SpaceMember", "Space", "User", "RateLimit" CASCADE',
  );
});

async function owner(): Promise<void> {
  const printed: string[] = [];
  const setup = new SetupTokenStore((l) => printed.push(l));
  setup.ensure();
  const setupToken = printed.at(-1)?.split(": ").at(-1);
  await registerFirstUser(
    prisma,
    { email: "Owner@Login.test", password: PW, displayName: "Nacho", setupToken },
    log,
    setup,
    { ip: IP },
  );
}

describe("login (F1-04)", () => {
  it("correo desconocido y contraseña mala devuelven el mismo 401, sin la contraseña en el log", async () => {
    await owner();
    lines.length = 0;
    const ctx = { ip: IP, userAgent: "vitest" };
    const unknown = await loginUser(
      prisma,
      { email: "nadie@login.test", password: PW },
      ctx,
      log,
    ).catch((err: Error) => err);
    const bad = await loginUser(
      prisma,
      { email: "owner@login.test", password: "otra-contrasena-99" },
      ctx,
      log,
    ).catch((err: Error) => err);
    expect(unknown).toBeInstanceOf(UnauthenticatedError);
    expect(bad).toBeInstanceOf(UnauthenticatedError);
    expect((unknown as Error).message).toBe(INVALID_CREDENTIALS);
    expect((bad as Error).message).toBe((unknown as Error).message);
    expect(lines.join("")).not.toContain(PW);
    expect(lines.join("")).not.toContain("otra-contrasena-99");
    const audits = await prisma.auditLog.findMany({ where: { action: "auth.login.failed" } });
    expect(audits).toHaveLength(2);
    expect(JSON.stringify(audits)).not.toContain(PW);
    expect(audits.every((a) => a.ip === IP)).toBe(true);
  });

  it("con la contraseña correcta guarda solo el hash, la IP y sobrevive a otro cliente", async () => {
    await owner();
    const result = await loginUser(
      prisma,
      { email: "owner@login.test", password: PW },
      { ip: IP, userAgent: "Nav/1.0\u0000" },
      log,
    );
    expect(result.user.displayName).toBe("Nacho");
    const row = await prisma.session.findFirstOrThrow();
    expect(row.tokenHash).toBe(hashSessionToken(result.token));
    expect(row.tokenHash).not.toContain(result.token);
    expect(row.ip).toBe(IP);
    expect(row.userAgent).toBe("Nav/1.0");
    const user = await prisma.user.findFirstOrThrow();
    expect(user.lastLoginAt).not.toBeNull();

    const other = new PrismaClient({ datasourceUrl: db.url });
    try {
      const again = await findSessionByToken(other, result.token);
      expect(again?.user.email).toBe("owner@login.test");
    } finally {
      await other.$disconnect();
    }

    await prisma.session.update({
      where: { id: row.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await findSessionByToken(prisma, result.token)).toBeNull();
  });

  it("cinco fallos bloquean el siguiente intento, también con la contraseña buena", async () => {
    await owner();
    const ctx = { ip: IP, userAgent: null };
    for (let i = 0; i < LOGIN_MAX_FAILURES; i += 1) {
      const err = await loginUser(
        prisma,
        { email: "owner@login.test", password: "clave-mala-0000" },
        ctx,
        log,
      ).catch((e: Error) => e);
      expect(err).toBeInstanceOf(UnauthenticatedError);
    }
    const blocked = await loginUser(
      prisma,
      { email: "owner@login.test", password: PW },
      ctx,
      log,
    ).catch((e: Error) => e);
    expect(blocked).toBeInstanceOf(RateLimitError);
    expect(await prisma.session.count()).toBe(0);

    await prisma.rateLimit.deleteMany();
    const ok = await loginUser(prisma, { email: "owner@login.test", password: PW }, ctx, log);
    expect(ok.user.email).toBe("owner@login.test");
    expect(await deleteSessionByToken(prisma, ok.token)).toBe(true);
    expect(await findSessionByToken(prisma, ok.token)).toBeNull();
  });

  it("el registro también tiene tope por IP y guarda la IP en el alta", async () => {
    const printed: string[] = [];
    const setup = new SetupTokenStore((l) => printed.push(l));
    setup.ensure();
    const setupToken = printed.at(-1)?.split(": ").at(-1);
    for (let i = 0; i < 30; i += 1) await consumeRegisterAttempt(prisma, IP);
    await expect(consumeRegisterAttempt(prisma, IP)).rejects.toBeInstanceOf(RateLimitError);
    await prisma.rateLimit.deleteMany();
    const created = await registerFirstUser(
      prisma,
      { email: "owner@login.test", password: PW, displayName: "Nacho", setupToken },
      log,
      setup,
      { ip: IP },
    );
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "auth.register" } });
    expect(audit.ip).toBe(IP);
    expect(audit.userId).toBe(created.id);
    expect(JSON.stringify(audit.metadata)).not.toContain(PW);
  });
});
