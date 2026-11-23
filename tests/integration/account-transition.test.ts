import { PrismaClient, type Prisma } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, RateLimitError, UnauthenticatedError } from "@/core/errors";
import {
  deactivateAccount,
  reactivateAccount,
  restoreAccount,
  retireAccount,
} from "@/server/auth/account-state";
import { INVALID_CREDENTIALS, loginUser } from "@/server/auth/login";
import { hashPassword } from "@/server/auth/password";
import { createLogger } from "@/core/logger";
import {
  SESSION_COOKIE,
  createSession,
  hashSessionToken,
  newSessionToken,
  readSession,
} from "@/server/auth/session";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const PW = "fake-transition-pass-01";
const SOCKET = "203.0.113.77";
const log = createLogger({ level: "error", sink: () => {} });

let db: TestDatabase;
let prisma: PrismaClient;
let prismaB: PrismaClient;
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
  prismaB = new PrismaClient({ datasourceUrl: db.url });
  passwordHash = await hashPassword(PW);
}, 120_000);

afterAll(async () => {
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await prismaB?.$disconnect();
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

/** Fila que el helper ya no puede crear: ejerce el trigger y readSession, no createSession. */
async function plantSession(userId: string) {
  const token = newSessionToken();
  const row = await prisma.session.create({
    data: {
      userId,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
    select: { id: true },
  });
  return { sessionId: row.id, token };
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
    const planted = await plantSession(owner.id);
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
    const planted = await plantSession(owner.id);
    expect(await sessionsOf(owner.id)).toBe(1);
    expect(await reactivateAccount(prisma, owner.id)).toBe("changed");
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await readSession(prisma, planted.token)).toBeNull();
    expect(await readSession(prisma, live.token)).toBeNull();
  });

  it("observar una fila plantada con la cuenta inactiva sigue revocándola (F1-04)", async () => {
    const owner = await user("observar@example.test");
    await prisma.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    const planted = await plantSession(owner.id);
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
    const planted = await plantSession(already.id);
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

describe("CR-49-1 createSession", () => {
  // La carrera en ambos sentidos tiene barrera. Si la transición ya cambió la
  // fila y sigue abierta, createSession o loginUser esperan y no insertan. Si
  // createSession (o el tx del login, que reutiliza el mismo bloqueo) confirma
  // la sesión con la fila tomada, la desactivación o el borrado esperan en un
  // segundo cliente y, al entrar, el trigger D-034 revoca esa sesión. No hay
  // gancho entre el FOR UPDATE y el INSERT de createSession; no se pausa
  // loginUser a mitad de su transacción interna. La espera se filtra por el
  // pid y la query de lockAccountRow (FOR UPDATE sobre "User" con deletedAt),
  // no por cualquier Lock de la BD.
  // Solo cuenta la espera de lockAccountRow (createSession o el login), no
  // cualquier Lock de la BD ni el FOR UPDATE del holder (lockFor).
  const LOCK_ACCOUNT_ROW = "%deletedAt%FOR UPDATE%";
  const TEST_ROLLBACK = "cr-49-1-test-rollback";

  async function lockAccountRowWaiters(): Promise<Array<{ pid: number; q: string }>> {
    return prisma.$queryRaw<Array<{ pid: number; q: string }>>`
      SELECT DISTINCT a.pid::int AS pid, left(a.query, 200) AS q
      FROM pg_stat_activity a
      JOIN pg_locks l ON l.pid = a.pid AND NOT l.granted
      WHERE a.datname = current_database()
        AND a.pid <> pg_backend_pid()
        AND a.wait_event_type = 'Lock'
        AND a.state = 'active'
        AND a.query ILIKE ${LOCK_ACCOUNT_ROW}
        AND position('"User"' in a.query) > 0
    `;
  }

  async function waitForLockWaiters(min: number): Promise<number> {
    const deadline = Date.now() + 3_000;
    let last: Array<{ pid: number; q: string }> = [];
    while (Date.now() < deadline) {
      last = await lockAccountRowWaiters();
      if (last.length >= min) return last.length;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    const activity = await prisma.$queryRaw<
      Array<{ pid: number; wait: string | null; granted: boolean | null; q: string }>
    >`
      SELECT a.pid::int AS pid, COALESCE(a.wait_event_type, '') AS wait,
             bool_or(l.granted) IS NOT TRUE AS granted,
             left(a.query, 160) AS q
      FROM pg_stat_activity a
      LEFT JOIN pg_locks l ON l.pid = a.pid
      WHERE a.pid <> pg_backend_pid()
        AND a.datname = current_database()
        AND a.state <> 'idle'
      GROUP BY a.pid, a.wait_event_type, a.query
    `;
    throw new Error(
      `esperaba al menos ${min} backends (pid/query de lockAccountRow) esperando un bloqueo y había ${last.length} (${JSON.stringify(last)}); activity=${JSON.stringify(activity)}`,
    );
  }

  /** Mantiene la transacción abierta después de `change`, con la fila ya bloqueada. */
  async function holdAccount(
    change: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ): Promise<{ release: () => void; abort: () => void; done: Promise<unknown> }> {
    let settle!: (commit: boolean) => void;
    const hold = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    let opened!: () => void;
    const ready = new Promise<void>((resolve) => {
      opened = resolve;
    });
    const done = prisma.$transaction(
      async (tx) => {
        await change(tx);
        opened();
        const commit = await hold;
        if (!commit) throw new Error(TEST_ROLLBACK);
      },
      { timeout: 15_000 },
    );
    await ready;
    return { release: () => settle(true), abort: () => settle(false), done };
  }

  async function expectRollback(done: Promise<unknown>): Promise<void> {
    await done.then(
      () => {
        throw new Error("la transacción debía hacer rollback");
      },
      (err: unknown) => {
        const text = err instanceof Error ? err.message : String(err);
        if (!text.includes(TEST_ROLLBACK)) throw err;
      },
    );
  }

  function startCreate(userId: string) {
    return createSession(prisma, { userId, ip: null, userAgent: null }).then(
      (session) => ({ created: true as const, session }),
      (err: unknown) => ({ created: false as const, err }),
    );
  }

  function startLogin(email: string, ip = SOCKET) {
    return loginUser(prisma, { email, password: PW }, { ip, userAgent: null, log }).then(
      (result) => ({ created: true as const, result }),
      (err: unknown) => ({ created: false as const, err }),
    );
  }

  it("una cuenta activa crea sesión; inactiva, borrada, ausente o con id inválido no", async () => {
    const owner = await user("cr49-ok@example.test");
    const created = await createSession(prisma, {
      userId: owner.id,
      ip: null,
      userAgent: null,
    });
    expect(await readSession(prisma, created.token)).not.toBeNull();
    expect(await sessionsOf(owner.id)).toBe(1);

    await prisma.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    expect(await sessionsOf(owner.id)).toBe(0);
    const disabled = await startCreate(owner.id);
    expect(disabled.created).toBe(false);
    if (!disabled.created) {
      expect(disabled.err).toBeInstanceOf(UnauthenticatedError);
      expect((disabled.err as UnauthenticatedError).message).toBe("Necesitas iniciar sesión");
    }
    expect(await sessionsOf(owner.id)).toBe(0);

    await prisma.user.update({
      where: { id: owner.id },
      data: { status: "active", deletedAt: new Date() },
    });
    const retired = await startCreate(owner.id);
    expect(retired.created).toBe(false);
    expect(await sessionsOf(owner.id)).toBe(0);

    await prisma.user.update({
      where: { id: owner.id },
      data: { status: "disabled" },
    });
    const both = await startCreate(owner.id);
    expect(both.created).toBe(false);
    expect(await sessionsOf(owner.id)).toBe(0);

    const missing = await startCreate("01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70");
    expect(missing.created).toBe(false);
    const malformed = await startCreate("no-es-uuid");
    expect(malformed.created).toBe(false);
    if (!malformed.created) expect(malformed.err).toBeInstanceOf(UnauthenticatedError);
    expect(await prisma.session.count()).toBe(0);
  });

  it("dentro de la transacción del llamador relee y no anida otra", async () => {
    const owner = await user("cr49-tx@example.test");
    const created = await prisma.$transaction(async (tx) => {
      await lockFor(tx, owner.id);
      return createSession(tx, { userId: owner.id, ip: null, userAgent: null });
    });
    expect(await readSession(prisma, created.token)).not.toBeNull();

    await prisma.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    expect(await sessionsOf(owner.id)).toBe(0);
    const refused = await prisma
      .$transaction((tx) => createSession(tx, { userId: owner.id, ip: null, userAgent: null }))
      .then(
        () => null,
        (err: unknown) => err,
      );
    expect(refused).toBeInstanceOf(UnauthenticatedError);
    expect(await sessionsOf(owner.id)).toBe(0);
  });

  it("el login de una cuenta desactivada sigue con el 401 genérico y sin sesión", async () => {
    const owner = await user("cr49-login@example.test");
    await prisma.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    const err = await loginUser(
      prisma,
      { email: owner.email, password: PW },
      { ip: SOCKET, userAgent: null, log },
    ).catch((caught: unknown) => caught);
    expect(err).toBeInstanceOf(UnauthenticatedError);
    expect((err as UnauthenticatedError).message).toBe(INVALID_CREDENTIALS);
    expect(await sessionsOf(owner.id)).toBe(0);
  });

  it("espera a la desactivación abierta y no deja sesión residual", async () => {
    const owner = await user("cr49-off@example.test");
    const other = await user("cr49-other@example.test");
    const kept = await createSession(prisma, { userId: other.id, ip: null, userAgent: null });
    const held = await holdAccount(async (tx) => {
      await tx.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
      expect(await tx.session.count({ where: { userId: owner.id } })).toBe(0);
    });
    const outcome = startCreate(owner.id);
    try {
      expect(await waitForLockWaiters(1)).toBeGreaterThan(0);
      expect(await sessionsOf(owner.id)).toBe(0);
    } finally {
      held.release();
      await held.done;
      await outcome;
    }
    const result = await outcome;
    expect(result.created).toBe(false);
    if (!result.created) expect(result.err).toBeInstanceOf(UnauthenticatedError);
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await readSession(prisma, kept.token)).not.toBeNull();
    await prisma.user.update({ where: { id: owner.id }, data: { status: "active" } });
    expect(await sessionsOf(owner.id)).toBe(0);
    const fresh = await createSession(prisma, { userId: owner.id, ip: null, userAgent: null });
    expect(await readSession(prisma, fresh.token)).not.toBeNull();
  }, 20_000);

  it("espera al borrado abierto y no deja sesión residual", async () => {
    const owner = await user("cr49-del@example.test");
    const held = await holdAccount(async (tx) => {
      await tx.user.update({ where: { id: owner.id }, data: { deletedAt: new Date() } });
      expect(await tx.session.count({ where: { userId: owner.id } })).toBe(0);
    });
    const outcome = startCreate(owner.id);
    try {
      expect(await waitForLockWaiters(1)).toBeGreaterThan(0);
      expect(await sessionsOf(owner.id)).toBe(0);
    } finally {
      held.release();
      await held.done;
      await outcome;
    }
    const result = await outcome;
    expect(result.created).toBe(false);
    if (!result.created) expect(result.err).toBeInstanceOf(UnauthenticatedError);
    expect(await sessionsOf(owner.id)).toBe(0);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(row.deletedAt).not.toBeNull();
  }, 20_000);

  it("con la fila bloqueada y la cuenta activa, espera y después crea la sesión", async () => {
    const owner = await user("cr49-hold@example.test");
    const held = await holdAccount((tx) => lockFor(tx, owner.id));
    const outcome = startCreate(owner.id);
    try {
      await waitForLockWaiters(1);
      expect(await sessionsOf(owner.id)).toBe(0);
    } finally {
      held.release();
      await held.done;
      await outcome;
    }
    const result = await outcome;
    expect(result.created).toBe(true);
    if (result.created) expect(await readSession(prisma, result.session.token)).not.toBeNull();
    expect(await sessionsOf(owner.id)).toBe(1);
  }, 20_000);

  it("si la sesión se confirma con la cuenta activa, desactivar o borrar la quita", async () => {
    const owner = await user("cr49-seq@example.test");
    const created = await createSession(prisma, { userId: owner.id, ip: null, userAgent: null });
    await prisma.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await readSession(prisma, created.token)).toBeNull();

    await prisma.user.update({ where: { id: owner.id }, data: { status: "active" } });
    const again = await createSession(prisma, { userId: owner.id, ip: null, userAgent: null });
    await prisma.user.update({ where: { id: owner.id }, data: { deletedAt: new Date() } });
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await readSession(prisma, again.token)).toBeNull();
    expect(await readSession(prisma, created.token)).toBeNull();
  });

  it("si la desactivación abierta hace rollback, createSession sí crea la sesión", async () => {
    const owner = await user("cr49-rollback@example.test");
    const held = await holdAccount(async (tx) => {
      await tx.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    });
    const outcome = startCreate(owner.id);
    try {
      expect(await waitForLockWaiters(1)).toBeGreaterThan(0);
      expect(await sessionsOf(owner.id)).toBe(0);
    } finally {
      held.abort();
      await expectRollback(held.done);
      await outcome;
    }
    const result = await outcome;
    expect(result.created).toBe(true);
    if (result.created) expect(await readSession(prisma, result.session.token)).not.toBeNull();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(row.status).toBe("active");
    expect(row.deletedAt).toBeNull();
    expect(await sessionsOf(owner.id)).toBe(1);
  }, 20_000);

  it("el login completo espera a la desactivación abierta y no deja sesión residual", async () => {
    const owner = await user("cr49-login-off@example.test");
    const held = await holdAccount(async (tx) => {
      await tx.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    });
    const outcome = startLogin(owner.email);
    try {
      expect(await waitForLockWaiters(1)).toBeGreaterThan(0);
      expect(await sessionsOf(owner.id)).toBe(0);
    } finally {
      held.release();
      await held.done;
      await outcome;
    }
    const result = await outcome;
    expect(result.created).toBe(false);
    if (!result.created) {
      expect(result.err).toBeInstanceOf(UnauthenticatedError);
      expect((result.err as UnauthenticatedError).message).toBe(INVALID_CREDENTIALS);
    }
    expect(await sessionsOf(owner.id)).toBe(0);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(row.status).toBe("disabled");
  }, 20_000);

  it("el login completo espera al borrado abierto y no deja sesión residual", async () => {
    const owner = await user("cr49-login-del@example.test");
    const held = await holdAccount(async (tx) => {
      await tx.user.update({ where: { id: owner.id }, data: { deletedAt: new Date() } });
    });
    const outcome = startLogin(owner.email, "203.0.113.78");
    try {
      expect(await waitForLockWaiters(1)).toBeGreaterThan(0);
      expect(await sessionsOf(owner.id)).toBe(0);
    } finally {
      held.release();
      await held.done;
      await outcome;
    }
    const result = await outcome;
    expect(result.created).toBe(false);
    if (!result.created) {
      expect(result.err).toBeInstanceOf(UnauthenticatedError);
      expect((result.err as UnauthenticatedError).message).toBe(INVALID_CREDENTIALS);
    }
    expect(await sessionsOf(owner.id)).toBe(0);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(row.deletedAt).not.toBeNull();
  }, 20_000);

  it("si createSession confirma primero, la desactivación espera y el trigger revoca la sesión", async () => {
    const owner = await user("cr49-rev-off@example.test");
    let token = "";
    const held = await holdAccount(async (tx) => {
      const created = await createSession(tx, { userId: owner.id, ip: null, userAgent: null });
      token = created.token;
      expect(await tx.session.count({ where: { userId: owner.id } })).toBe(1);
    });
    const outcome = deactivateAccount(prismaB, owner.id).then(
      (result) => ({ ok: true as const, result }),
      (err: unknown) => ({ ok: false as const, err }),
    );
    try {
      expect(await waitForLockWaiters(1)).toBeGreaterThan(0);
      expect(await sessionsOf(owner.id)).toBe(0);
    } finally {
      held.release();
      await held.done;
      await outcome;
    }
    const result = await outcome;
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.result).toBe("changed");
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await readSession(prisma, token)).toBeNull();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(row.status).toBe("disabled");
  }, 20_000);

  it("si createSession confirma primero, el borrado espera y el trigger revoca la sesión", async () => {
    const owner = await user("cr49-rev-del@example.test");
    let token = "";
    const held = await holdAccount(async (tx) => {
      const created = await createSession(tx, { userId: owner.id, ip: null, userAgent: null });
      token = created.token;
      expect(await tx.session.count({ where: { userId: owner.id } })).toBe(1);
    });
    const outcome = retireAccount(prismaB, owner.id).then(
      (result) => ({ ok: true as const, result }),
      (err: unknown) => ({ ok: false as const, err }),
    );
    try {
      expect(await waitForLockWaiters(1)).toBeGreaterThan(0);
      expect(await sessionsOf(owner.id)).toBe(0);
    } finally {
      held.release();
      await held.done;
      await outcome;
    }
    const result = await outcome;
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.result).toBe("changed");
    expect(await sessionsOf(owner.id)).toBe(0);
    expect(await readSession(prisma, token)).toBeNull();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(row.deletedAt).not.toBeNull();
  }, 20_000);
});

function lockFor(tx: Prisma.TransactionClient, userId: string): Promise<unknown> {
  return tx.$queryRaw`SELECT id::text AS id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
}
