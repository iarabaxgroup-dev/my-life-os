import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, RateLimitError, UnauthenticatedError } from "@/core/errors";
import {
  deactivateAccount,
  reactivateAccount,
  restoreAccount,
  retireAccount,
} from "@/server/auth/account-state";
import { loginUser } from "@/server/auth/login";
import { hashPassword } from "@/server/auth/password";
import { createLogger } from "@/core/logger";
import {
  SESSION_COOKIE,
  createSession,
  hashSessionToken,
  readSession,
} from "@/server/auth/session";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const PW = "fake-transition-pass-01";
const SOCKET = "203.0.113.77";
const log = createLogger({ level: "error", sink: () => {} });

let db: TestDatabase;
let prisma: PrismaClient;
let passwordHash: string;
let gate: (req: Request) => Promise<Response>;

beforeAll(async () => {
  db = await startTestDatabase();
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("APP_URL", "https://app.test");
  vi.stubEnv("NODE_ENV", "test");
  delete (globalThis as { prisma?: unknown }).prisma;
  ({ GET: gate } = await import("@/app/acceso-interno/route"));
  prisma = new PrismaClient({ datasourceUrl: db.url });
  passwordHash = await hashPassword(PW);
}, 120_000);

afterAll(async () => {
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

async function user(email = "ada@example.test") {
  return prisma.user.create({
    data: {
      email,
      passwordHash,
      passwordNormalization: "nfc",
      displayName: "Ada",
    },
  });
}

async function sessionsOf(userId: string) {
  return prisma.session.count({ where: { userId } });
}

describe("D-034 sin observación de cookie", () => {
  it("disabled → active por UPDATE no lee la sesión y deja inválidas las antiguas", async () => {
    const owner = await user();
    const tokens = await Promise.all(
      [1, 2, 3].map(() => createSession(prisma, { userId: owner.id, ip: null, userAgent: null })),
    );
    const hashes = tokens.map((s) => hashSessionToken(s.token));

    await prisma.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await prisma.session.findMany({ where: { tokenHash: { in: hashes } } })).toEqual([]);

    await prisma.user.update({ where: { id: owner.id }, data: { status: "active" } });
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await prisma.session.findMany({ where: { tokenHash: { in: hashes } } })).toEqual([]);

    for (const token of tokens) {
      expect(await readSession(prisma, token.token)).toBeNull();
      const res = await gate(
        new Request("http://127.0.0.1:3000/acceso-interno", {
          headers: {
            cookie: `${SESSION_COOKIE}=${token.token}`,
            "x-mylifeos-path": "/cuenta",
          },
        }),
      );
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).not.toContain(token.token);
    }

    const fresh = await loginUser(
      prisma,
      { email: owner.email, password: PW },
      { ip: SOCKET, userAgent: null, log },
    );
    expect(await readSession(prisma, fresh.session.token)).not.toBeNull();
    for (const token of tokens) expect(await readSession(prisma, token.token)).toBeNull();
    const allowed = await gate(
      new Request("http://127.0.0.1:3000/acceso-interno", {
        headers: {
          cookie: `${SESSION_COOKIE}=${fresh.session.token}`,
          "x-mylifeos-path": "/cuenta",
        },
      }),
    );
    expect(allowed.status).toBe(404);
    const page = await allowed.text();
    expect(page).not.toContain(PW);
    expect(page).not.toContain(owner.email);
  });

  it("deletedAt → restaurado por SQL no lee la sesión y no revive las antiguas", async () => {
    const owner = await user("restaurar@example.test");
    const tokens = await Promise.all(
      [1, 2].map(() => createSession(prisma, { userId: owner.id, ip: null, userAgent: null })),
    );
    await prisma.$executeRaw`UPDATE "User" SET "deletedAt" = now() WHERE id = ${owner.id}::uuid`;
    expect(await sessionsOf(owner.id)).toBe(0);
    await prisma.$executeRaw`UPDATE "User" SET "deletedAt" = NULL WHERE id = ${owner.id}::uuid`;
    expect(await sessionsOf(owner.id)).toBe(0);
    for (const token of tokens) expect(await readSession(prisma, token.token)).toBeNull();

    const fresh = await loginUser(
      prisma,
      { email: owner.email, password: PW },
      { ip: SOCKET, userAgent: null, log },
    );
    expect(fresh.user.id).toBe(owner.id);
    expect(await sessionsOf(owner.id)).toBe(1);
  });

  it("el login nuevo solo entra si la cuenta está activa y no borrada", async () => {
    const owner = await user("estado@example.test");
    const old = await createSession(prisma, { userId: owner.id, ip: null, userAgent: null });
    expect(await retireAccount(prisma, owner.id)).toBe("changed");
    expect(await sessionsOf(owner.id)).toBe(0);
    const planted = await createSession(prisma, { userId: owner.id, ip: null, userAgent: null });
    expect(await retireAccount(prisma, owner.id)).toBe("unchanged");
    expect(await prisma.session.findUnique({ where: { id: planted.sessionId } })).not.toBeNull();

    expect(await deactivateAccount(prisma, owner.id)).toBe("changed");
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await restoreAccount(prisma, owner.id)).toBe("changed");
    expect(await sessionsOf(owner.id)).toBe(0);
    const stillDisabled = await loginUser(
      prisma,
      { email: owner.email, password: PW },
      { ip: SOCKET, userAgent: null, log },
    ).catch((err: unknown) => err);
    expect(stillDisabled).toBeInstanceOf(UnauthenticatedError);
    expect(await sessionsOf(owner.id)).toBe(0);

    await prisma.user.update({ where: { id: owner.id }, data: { deletedAt: new Date() } });
    expect(await reactivateAccount(prisma, owner.id)).toBe("changed");
    const stillDeleted = await loginUser(
      prisma,
      { email: owner.email, password: PW },
      { ip: "203.0.113.78", userAgent: null, log },
    ).catch((err: unknown) => err);
    expect(stillDeleted).toBeInstanceOf(UnauthenticatedError);
    expect(await sessionsOf(owner.id)).toBe(0);

    expect(await restoreAccount(prisma, owner.id)).toBe("changed");
    const fresh = await loginUser(
      prisma,
      { email: owner.email, password: PW },
      { ip: "203.0.113.79", userAgent: null, log },
    );
    expect(fresh.session.sessionId).not.toBe(old.sessionId);
    expect(await readSession(prisma, old.token)).toBeNull();
    expect(await readSession(prisma, planted.token)).toBeNull();
    expect(await readSession(prisma, fresh.session.token)).not.toBeNull();
    expect(await prisma.user.count()).toBe(1);
  });

  it("un no-op y lastLoginAt no borran sesiones; reactivar sí borra la plantada", async () => {
    const owner = await user("noop@example.test");
    const live = await createSession(prisma, { userId: owner.id, ip: null, userAgent: null });
    expect(await reactivateAccount(prisma, owner.id)).toBe("unchanged");
    await prisma.user.update({ where: { id: owner.id }, data: { status: "active" } });
    await prisma.user.update({ where: { id: owner.id }, data: { lastLoginAt: new Date() } });
    expect(await readSession(prisma, live.token)).not.toBeNull();

    expect(await deactivateAccount(prisma, owner.id)).toBe("changed");
    expect(await sessionsOf(owner.id)).toBe(0);
    const planted = await createSession(prisma, { userId: owner.id, ip: null, userAgent: null });
    expect(await sessionsOf(owner.id)).toBe(1);
    expect(await reactivateAccount(prisma, owner.id)).toBe("changed");
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await readSession(prisma, planted.token)).toBeNull();
    expect(await readSession(prisma, live.token)).toBeNull();
  });

  it("observar una fila plantada con la cuenta inactiva sigue revocándola (F1-04)", async () => {
    const owner = await user("observar@example.test");
    await prisma.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    const planted = await createSession(prisma, { userId: owner.id, ip: null, userAgent: null });
    expect(await sessionsOf(owner.id)).toBe(1);
    expect(await readSession(prisma, planted.token)).toBeNull();
    expect(await sessionsOf(owner.id)).toBe(0);
  });

  it("updateMany solo revoca a quien cambia de estado", async () => {
    const activeA = await user("a@example.test");
    const activeB = await user("b@example.test");
    const already = await user("c@example.test");
    await createSession(prisma, { userId: activeA.id, ip: null, userAgent: null });
    await createSession(prisma, { userId: activeA.id, ip: null, userAgent: null });
    await createSession(prisma, { userId: activeB.id, ip: null, userAgent: null });
    await prisma.user.update({ where: { id: already.id }, data: { status: "disabled" } });
    const planted = await createSession(prisma, { userId: already.id, ip: null, userAgent: null });
    await prisma.user.updateMany({ data: { status: "disabled" } });
    expect(await sessionsOf(activeA.id)).toBe(0);
    expect(await sessionsOf(activeB.id)).toBe(0);
    expect(await prisma.session.findUnique({ where: { id: planted.sessionId } })).not.toBeNull();
  });

  it("un id ajeno no borra sesiones de otra cuenta", async () => {
    const owner = await user("propia@example.test");
    const other = await user("ajena@example.test");
    const kept = await createSession(prisma, { userId: other.id, ip: null, userAgent: null });
    await expect(deactivateAccount(prisma, "no-es-uuid")).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      deactivateAccount(prisma, "01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70"),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await readSession(prisma, kept.token)).not.toBeNull();
    expect(await sessionsOf(owner.id)).toBe(0);
  });

  it("el trigger existe y un Space borrado no impide el login ni se audita", async () => {
    const rows = await prisma.$queryRaw<Array<{ tgname: string }>>`
      SELECT tgname FROM pg_trigger
      WHERE tgname = 'user_account_transition_revoke_sessions' AND NOT tgisinternal
    `;
    expect(rows.map((r) => r.tgname)).toEqual(["user_account_transition_revoke_sessions"]);

    const owner = await user("space@example.test");
    const space = await prisma.space.create({
      data: { name: "Personal", type: "personal", ownerId: owner.id, deletedAt: new Date() },
    });
    await prisma.spaceMember.create({
      data: { spaceId: space.id, userId: owner.id, role: "owner" },
    });
    const result = await loginUser(
      prisma,
      { email: owner.email, password: PW },
      { ip: SOCKET, userAgent: null, log },
    );
    expect(await readSession(prisma, result.session.token)).not.toBeNull();
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "auth.login.success" },
    });
    expect(audit.spaceId).toBeNull();
  });

  it("desactivar a la vez que un login no deja sesiones vivas", async () => {
    const owner = await user("carrera@example.test");
    for (let i = 0; i < 4; i++) {
      await prisma.rateLimit.deleteMany();
      await prisma.user.update({ where: { id: owner.id }, data: { status: "active" } });
      await prisma.session.deleteMany({ where: { userId: owner.id } });
      const [login, disable] = await Promise.allSettled([
        loginUser(
          prisma,
          { email: owner.email, password: PW },
          { ip: `203.0.113.${10 + i}`, userAgent: null, log },
        ),
        prisma.user.update({ where: { id: owner.id }, data: { status: "disabled" } }),
      ]);
      expect(disable.status).toBe("fulfilled");
      if (login.status === "rejected") {
        expect(login.reason).toBeInstanceOf(UnauthenticatedError);
        expect(login.reason).not.toBeInstanceOf(RateLimitError);
      }
      const row = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
      expect(row.status).toBe("disabled");
      expect(await sessionsOf(owner.id)).toBe(0);
      if (login.status === "fulfilled") {
        expect(await readSession(prisma, login.value.session.token)).toBeNull();
      }
    }
  }, 60_000);

  it("restaurar a la vez que un login no revive la sesión anterior", async () => {
    const owner = await user("carrera-restore@example.test");
    const old = await createSession(prisma, { userId: owner.id, ip: null, userAgent: null });
    await prisma.$executeRaw`UPDATE "User" SET "deletedAt" = now() WHERE id = ${owner.id}::uuid`;
    expect(await sessionsOf(owner.id)).toBe(0);
    await prisma.rateLimit.deleteMany();
    const [login, restored] = await Promise.allSettled([
      loginUser(prisma, { email: owner.email, password: PW }, { ip: SOCKET, userAgent: null, log }),
      restoreAccount(prisma, owner.id),
    ]);
    expect(restored.status).toBe("fulfilled");
    expect(await readSession(prisma, old.token)).toBeNull();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(row.deletedAt).toBeNull();
    expect(row.status).toBe("active");
    if (login.status === "fulfilled") {
      expect(login.value.session.sessionId).not.toBe(old.sessionId);
      expect(await readSession(prisma, login.value.session.token)).not.toBeNull();
    } else {
      expect(login.reason).toBeInstanceOf(UnauthenticatedError);
      expect(await sessionsOf(owner.id)).toBe(0);
    }
    const again = await loginUser(
      prisma,
      { email: owner.email, password: PW },
      { ip: "203.0.113.90", userAgent: null, log },
    );
    expect(await readSession(prisma, again.session.token)).not.toBeNull();
    expect(await readSession(prisma, old.token)).toBeNull();
  }, 60_000);
});
