import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RateLimitError, UnauthenticatedError, toHttpError } from "@/core/errors";
import { createLogger } from "@/core/logger";
import { loginUser } from "@/server/auth/login";
import { loginIdentityKey } from "@/server/auth/rate-limit";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { registerFirstUser } from "@/server/auth/register";
import {
  createSession,
  hashSessionToken,
  readSession,
  sanitizeUserAgent,
  SESSION_COOKIE,
} from "@/server/auth/session";
import { SetupTokenStore } from "@/server/auth/setup-token";
import { stampSocketHeaders } from "@/server/http/socket-stamp";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const APP = "https://app.test";
const PW = "fake-login-pass-0123";
const SOCKET = "203.0.113.44";
const lines: string[] = [];
const log = createLogger({ level: "debug", sink: (l) => lines.push(l) });

let db: TestDatabase;
let prisma: PrismaClient;
let login: (req: Request) => Promise<Response>;
let logout: (req: Request) => Promise<Response>;
let register: (req: Request) => Promise<Response>;

beforeAll(async () => {
  db = await startTestDatabase();
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("APP_URL", APP);
  vi.stubEnv("NODE_ENV", "test");
  vi.spyOn(process.stdout, "write").mockImplementation((c) => {
    lines.push(String(c));
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((c) => {
    lines.push(String(c));
    return true;
  });
  delete (globalThis as { prisma?: unknown }).prisma;
  ({ POST: login } = await import("@/app/api/v1/auth/login/route"));
  ({ POST: logout } = await import("@/app/api/v1/auth/logout/route"));
  ({ POST: register } = await import("@/app/api/v1/auth/register/route"));
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  vi.restoreAllMocks();
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  lines.length = 0;
  await prisma.$executeRawUnsafe(
    'TRUNCATE "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

function request(path: string, body: unknown, extra: Record<string, string> = {}) {
  const headers = new Headers({
    "content-type": "application/json",
    origin: APP,
    host: new URL(APP).host,
    "x-requested-with": "myos",
    "x-forwarded-for": "198.51.100.50, 198.51.100.51",
    "user-agent": "TestAgent/1.0",
    ...extra,
  });
  stampSocketHeaders(headers, SOCKET);
  return new Request(`${APP}${path}`, {
    method: "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const notBreached = { isBreached: async () => false, clientIp: SOCKET };

async function createOwner(email: string, password = PW) {
  const printed: string[] = [];
  const setup = new SetupTokenStore((l) => printed.push(l));
  setup.ensure();
  const setupToken = printed.at(-1)?.split(": ").at(-1) ?? "";
  return registerFirstUser(
    prisma,
    { email, password, displayName: "Ada", setupToken },
    log,
    setup,
    notBreached,
  );
}

function cookieOf(res: Response): { token: string; header: string } {
  const header = res.headers.getSetCookie().join("\n");
  const token = /mlos_session=([^;\s]+)/.exec(header)?.[1] ?? "";
  return { token, header };
}

const invalidBody = {
  error: { code: "UNAUTHENTICATED", message: "Credenciales no válidas" },
};

describe("login, logout y sesión (F1-04)", () => {
  it("correo desconocido y contraseña mala devuelven el mismo cuerpo, sin cookie", async () => {
    await createOwner("ada@example.test");
    lines.length = 0;
    const unknown = await login(
      request("/api/v1/auth/login", { email: "nobody-xyz@example.test", password: PW }),
    );
    const wrong = await login(
      request("/api/v1/auth/login", { email: "ada@example.test", password: `${PW}-no` }),
    );
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(await unknown.json()).toEqual(invalidBody);
    expect(await wrong.json()).toEqual(invalidBody);
    expect(unknown.headers.getSetCookie().join("")).not.toContain(SESSION_COOKIE);
    expect(await prisma.session.count()).toBe(0);
    const blob = lines.join("\n");
    expect(blob).not.toContain(PW);
    expect(blob.toLowerCase()).not.toContain("ada@example.test");
    expect(blob.toLowerCase()).not.toContain("nobody-xyz@example.test");
  });

  it("el tiempo de un correo inexistente y el de una contraseña mala son del mismo orden", async () => {
    await createOwner("ada@example.test");
    await login(request("/api/v1/auth/login", { email: "warm-up-xyz@example.test", password: PW }));
    const time = async (email: string, password: string) => {
      const t = performance.now();
      await login(request("/api/v1/auth/login", { email, password }));
      return performance.now() - t;
    };
    const missing = await time("missing-xyz@example.test", PW);
    const bad = await time("ada@example.test", `${PW}-no`);
    // Argon2id domina las dos ramas. El suelo evita un atajo que ni siquiera verifique.
    expect(Math.min(missing, bad)).toBeGreaterThan(5);
    expect(Math.max(missing, bad) / Math.min(missing, bad)).toBeLessThan(8);
  });

  it("login correcto: cookie HttpOnly/SameSite/Secure, hash en BD, IP del socket y sesión nueva", async () => {
    await createOwner("Ada@Example.test");
    lines.length = 0;
    const first = await login(
      request("/api/v1/auth/login", { email: " ada@example.test ", password: PW }),
    );
    expect(first.status).toBe(200);
    const body = await first.json();
    expect(body.user).toMatchObject({ email: "ada@example.test", displayName: "Ada" });
    const a = cookieOf(first);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(body)).not.toContain(a.token);
    expect(a.header.toLowerCase()).toContain("httponly");
    expect(a.header.toLowerCase()).toContain("samesite=lax");
    expect(a.header).toContain("Secure");
    expect(a.header).not.toContain(PW);
    const row = await prisma.session.findFirstOrThrow();
    expect(row.tokenHash).toBe(hashSessionToken(a.token));
    expect(row.tokenHash).not.toContain(a.token);
    expect(row.ip).toBe(SOCKET);
    expect(row.userAgent).toBe("TestAgent/1.0");
    expect(sanitizeUserAgent("TestAgent/1.0\u0000no")).toBe("TestAgent/1.0no");
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "auth.login.success" },
    });
    expect(audit.ip).toBe(SOCKET);
    expect(JSON.stringify(audit)).not.toContain(PW);
    expect(JSON.stringify(audit)).not.toContain(a.token);

    const second = await login(
      request("/api/v1/auth/login", { email: "ada@example.test", password: PW }),
    );
    const b = cookieOf(second);
    expect(b.token).not.toBe(a.token);
    const sessions = await prisma.session.findMany({ orderBy: { createdAt: "asc" } });
    expect(sessions).toHaveLength(2);
    expect(sessions[0]?.id).not.toBe(sessions[1]?.id);
    expect(await readSession(prisma, a.token)).not.toBeNull();
    expect(await readSession(prisma, b.token)).not.toBeNull();
    expect(lines.join("\n")).not.toContain(a.token);
    expect(lines.join("\n")).not.toContain(b.token);
    expect(lines.join("\n")).not.toContain(PW);
  });

  it("logout invalida solo esa sesión; un Origin distinto no la borra", async () => {
    await createOwner("ada@example.test");
    const first = cookieOf(
      await login(request("/api/v1/auth/login", { email: "ada@example.test", password: PW })),
    );
    const second = cookieOf(
      await login(request("/api/v1/auth/login", { email: "ada@example.test", password: PW })),
    );
    const forged = await logout(
      request("/api/v1/auth/logout", undefined, {
        origin: "https://evil.test",
        cookie: `${SESSION_COOKIE}=${first.token}`,
      }),
    );
    expect(forged.status).toBe(403);
    expect(await readSession(prisma, first.token)).not.toBeNull();

    const notJson = await logout(
      request("/api/v1/auth/logout", undefined, {
        "content-type": "text/plain",
        cookie: `${SESSION_COOKIE}=${first.token}`,
      }),
    );
    expect(notJson.status).toBe(415);
    expect(await readSession(prisma, first.token)).not.toBeNull();
    const wrongHost = await logout(
      request("/api/v1/auth/logout", undefined, {
        host: "evil.test",
        cookie: `${SESSION_COOKIE}=${first.token}`,
      }),
    );
    expect(wrongHost.status).toBe(403);
    expect(await readSession(prisma, first.token)).not.toBeNull();

    const withAction = await logout(
      request("/api/v1/auth/logout", undefined, {
        "next-action": "forjado",
        origin: "https://evil.test",
        cookie: `${SESSION_COOKIE}=${first.token}`,
      }),
    );
    expect(withAction.status).toBe(403);
    expect(await readSession(prisma, first.token)).not.toBeNull();
    const actionNotJson = await logout(
      request("/api/v1/auth/logout", undefined, {
        "next-action": "forjado",
        "content-type": "text/plain",
        cookie: `${SESSION_COOKIE}=${first.token}`,
      }),
    );
    expect(actionNotJson.status).toBe(415);
    expect(await readSession(prisma, first.token)).not.toBeNull();

    const gone = await logout(
      request("/api/v1/auth/logout", undefined, { cookie: `${SESSION_COOKIE}=${first.token}` }),
    );
    expect(gone.status).toBe(204);
    expect(cookieOf(gone).header.toLowerCase()).toContain("max-age=0");
    const cleared = cookieOf(gone).header;
    for (const name of [
      "mlos-theme",
      "mlos-accent",
      "mlos-appearance-style",
      "mlos-reduced-transparency",
    ] as const) {
      const line = cleared.split("\n").find((row) => row.startsWith(`${name}=`)) ?? "";
      expect(line.startsWith(`${name}=`)).toBe(true);
      expect(line.toLowerCase()).toContain("max-age=0");
      expect(line).toContain("Secure");
    }
    expect(await readSession(prisma, first.token)).toBeNull();
    expect(
      await prisma.session.findUnique({ where: { tokenHash: hashSessionToken(first.token) } }),
    ).toBeNull();
    expect(await readSession(prisma, second.token)).not.toBeNull();
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "auth.logout" } });
    expect(audit.ip).toBe(SOCKET);
    expect(JSON.stringify(audit)).not.toContain(first.token);

    const again = await logout(request("/api/v1/auth/logout", undefined));
    expect(again.status).toBe(204);
  });

  it("una sesión caducada no se lee; el logout la borra igual", async () => {
    await createOwner("ada@example.test");
    const { token } = cookieOf(
      await login(request("/api/v1/auth/login", { email: "ada@example.test", password: PW })),
    );
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await readSession(prisma, token)).toBeNull();
    const res = await logout(
      request("/api/v1/auth/logout", undefined, { cookie: `${SESSION_COOKIE}=${token}` }),
    );
    expect(res.status).toBe(204);
    expect(await prisma.session.count()).toBe(0);
  });

  it("la sesión deslizante alarga la caducidad si lleva una hora sin verse", async () => {
    await createOwner("ada@example.test");
    const { token } = cookieOf(
      await login(request("/api/v1/auth/login", { email: "ada@example.test", password: PW })),
    );
    const past = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await prisma.session.updateMany({ data: { lastSeenAt: past } });
    const before = await prisma.session.findFirstOrThrow();
    const seen = await readSession(prisma, token, new Date());
    expect(seen).not.toBeNull();
    const after = await prisma.session.findFirstOrThrow();
    expect(after.expiresAt.getTime()).toBeGreaterThan(before.expiresAt.getTime());
  });

  it("usuario borrado o desactivado: el mismo 401 aunque la contraseña sea la buena", async () => {
    await createOwner("ada@example.test");
    const wrong = await login(
      request("/api/v1/auth/login", { email: "ada@example.test", password: `${PW}-no` }),
    );
    const wrongJson = await wrong.json();
    await prisma.user.updateMany({ data: { deletedAt: new Date() } });
    const deleted = await login(
      request("/api/v1/auth/login", { email: "ada@example.test", password: PW }),
    );
    expect(deleted.status).toBe(401);
    expect(await deleted.json()).toEqual(wrongJson);
    await prisma.user.updateMany({ data: { deletedAt: null, status: "disabled" } });
    const disabled = await login(
      request("/api/v1/auth/login", { email: "ada@example.test", password: PW }),
    );
    expect(disabled.status).toBe(401);
    expect(await disabled.json()).toEqual(wrongJson);
    expect(await prisma.session.count()).toBe(0);
    expect(lines.join("\n")).not.toContain(PW);
  });

  it("cinco fallos y el siguiente es 429, también con la contraseña buena; la ventana nueva vuelve a abrir", async () => {
    await createOwner("ada@example.test");
    for (let i = 0; i < 5; i++) {
      const res = await login(
        request("/api/v1/auth/login", { email: "ada@example.test", password: `${PW}-no` }),
      );
      expect(res.status).toBe(401);
    }
    const blocked = await login(
      request("/api/v1/auth/login", { email: "ada@example.test", password: PW }),
    );
    expect(blocked.status).toBe(429);
    const blockedBody = await blocked.json();
    expect(blockedBody.error.code).toBe("RATE_LIMITED");
    expect(blocked.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(JSON.stringify(blockedBody)).not.toContain(PW);
    expect(await prisma.session.count()).toBe(0);

    const later = new Date(Date.now() + 16 * 60 * 1000);
    const again = await loginUser(
      prisma,
      { email: "ada@example.test", password: PW },
      { ip: SOCKET, userAgent: null, now: later, log },
    );
    expect(again.session.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(lines.join("\n")).not.toContain(again.session.token);
  });

  it("el registro también se bloquea a la sexta petición validada, por IP", async () => {
    const body = { email: "a@b.test", password: PW, displayName: "A", setupToken: "no-vale" };
    for (let i = 0; i < 5; i++) {
      expect((await register(request("/api/v1/auth/register", body))).status).toBe(403);
    }
    const blocked = await register(request("/api/v1/auth/register", body));
    expect(blocked.status).toBe(429);
    expect(await prisma.user.count()).toBe(0);
  });

  it("D-033: un alta nueva guarda nfc y entra con NFC o con NFD", async () => {
    const nfd = "cafe\u0301-clave-1234";
    const nfc = nfd.normalize("NFC");
    expect(nfc).not.toBe(nfd);
    let checked = "";
    const printed: string[] = [];
    const setup = new SetupTokenStore((line) => printed.push(line));
    setup.ensure();
    const setupToken = printed.at(-1)?.split(": ").at(-1) ?? "";
    await registerFirstUser(
      prisma,
      { email: "unicode@example.test", password: nfd, displayName: "Ada", setupToken },
      log,
      setup,
      {
        clientIp: SOCKET,
        isBreached: async (password) => {
          checked = password;
          return false;
        },
      },
    );
    expect(checked).toBe(nfc);
    expect(checked).not.toBe(nfd);
    const row = await prisma.user.findUniqueOrThrow({ where: { email: "unicode@example.test" } });
    expect(row.passwordNormalization).toBe("nfc");
    expect(await verifyPassword(row.passwordHash, nfc)).toBe(true);
    expect(await verifyPassword(row.passwordHash, nfd)).toBe(false);
    expect(row.passwordHash).not.toContain(nfd);
    expect(row.passwordHash).not.toContain(nfc);

    const asNfc = await login(
      request("/api/v1/auth/login", { email: "unicode@example.test", password: nfc }),
    );
    expect(asNfc.status).toBe(200);
    expect(JSON.stringify(await asNfc.json())).not.toContain("passwordNormalization");
    const asNfd = await login(
      request("/api/v1/auth/login", { email: "unicode@example.test", password: nfd }),
    );
    expect(asNfd.status).toBe(200);
    const still = await prisma.user.findUniqueOrThrow({ where: { email: "unicode@example.test" } });
    expect(still.passwordNormalization).toBe("nfc");
    expect(still.passwordHash).toBe(row.passwordHash);
    expect(lines.join("\n")).not.toContain(nfd);
    expect(lines.join("\n")).not.toContain(nfc);
  });

  it("D-033: una cuenta raw solo acepta la forma exacta y no pasa a nfc al entrar", async () => {
    const nfd = "cafe\u0301-clave-1234";
    const nfc = nfd.normalize("NFC");
    const hash = await hashPassword(nfd);
    await prisma.user.create({
      data: {
        email: "raw@example.test",
        passwordHash: hash,
        displayName: "Raw",
        passwordNormalization: "raw",
      },
    });
    const other = await login(
      request("/api/v1/auth/login", { email: "raw@example.test", password: nfc }),
    );
    expect(other.status).toBe(401);
    expect(JSON.stringify(await other.json())).not.toContain("passwordNormalization");
    const same = await login(
      request("/api/v1/auth/login", { email: "raw@example.test", password: nfd }),
    );
    expect(same.status).toBe(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { email: "raw@example.test" } });
    expect(row.passwordNormalization).toBe("raw");
    expect(row.passwordHash).toBe(hash);
    expect(lines.join("\n")).not.toContain(nfd);
    expect(lines.join("\n")).not.toContain(nfc);
  });

  it("un sello de IP falso no se acepta y el Origin tiene que ser el de APP_URL", async () => {
    await createOwner("ada@example.test");
    const headers = new Headers({
      "content-type": "application/json",
      origin: APP,
      host: new URL(APP).host,
      "x-requested-with": "myos",
      "x-forwarded-for": "198.51.100.77",
      "x-myos-socket-ip": "198.51.100.77",
      "x-myos-socket-mac": "forged",
      "x-forwarded-host": "evil.test",
    });
    const res = await login(
      new Request(`${APP}/api/v1/auth/login`, {
        method: "POST",
        headers,
        body: JSON.stringify({ email: "ada@example.test", password: `${PW}-no` }),
      }),
    );
    expect(res.status).toBe(401);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "auth.login.failure" },
    });
    expect(audit.ip).toBe("unverified");

    const badOrigin = await login(
      request(
        "/api/v1/auth/login",
        { email: "ada@example.test", password: PW },
        { origin: "http://app.test" },
      ),
    );
    expect(badOrigin.status).toBe(403);
    expect(await prisma.session.count()).toBe(0);
  });

  it("CR-48-1: el 429 por correo no distingue si la cuenta existe", async () => {
    await createOwner("ada@example.test");
    const bad = `${PW}-no`;
    const ipA = "203.0.113.90";
    const ipB = "198.51.100.10";
    for (let i = 0; i < 5; i++) {
      const err = await loginUser(
        prisma,
        { email: " Ada@Example.TEST ", password: bad },
        { ip: ipA, userAgent: null, log },
      ).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(UnauthenticatedError);
      expect(toHttpError(err).status).toBe(401);
    }
    const locked = await loginUser(
      prisma,
      { email: "ada@example.test", password: bad },
      { ip: ipB, userAgent: null, log },
    ).catch((e: unknown) => e);
    expect(locked).toBeInstanceOf(RateLimitError);
    const lockedHttp = toHttpError(locked);
    expect(lockedHttp.status).toBe(429);
    expect(lockedHttp.headers?.["Retry-After"]).toMatch(/^\d+$/);
    expect(JSON.stringify(lockedHttp.body)).not.toContain("ada@example.test");

    const missing = await loginUser(
      prisma,
      { email: "nobody-xyz@example.test", password: bad },
      { ip: ipB, userAgent: null, log },
    ).catch((e: unknown) => e);
    expect(missing).toBeInstanceOf(UnauthenticatedError);
    expect(toHttpError(missing).status).toBe(401);
    expect(toHttpError(missing).headers?.["Retry-After"]).toBeUndefined();

    const ipC = "203.0.113.91";
    const ipD = "198.51.100.11";
    for (let i = 0; i < 5; i++) {
      const err = await loginUser(
        prisma,
        { email: "ghost@example.test", password: bad },
        { ip: ipC, userAgent: null, log },
      ).catch((e: unknown) => e);
      expect(toHttpError(err).status).toBe(401);
    }
    const ghostLocked = await loginUser(
      prisma,
      { email: "Ghost@Example.test", password: bad },
      { ip: ipD, userAgent: null, log },
    ).catch((e: unknown) => e);
    expect(toHttpError(ghostLocked).status).toBe(429);
    expect(toHttpError(ghostLocked).headers?.["Retry-After"]).toMatch(/^\d+$/);

    const keys = await prisma.rateLimit.findMany();
    const blob = keys.map((k) => k.key).join("\n");
    expect(blob).not.toContain("ada@");
    expect(blob).not.toContain("ghost@");
    expect(blob).not.toContain(PW);
    expect(lines.join("\n")).not.toContain("ada@example.test");
    expect(lines.join("\n")).not.toContain("ghost@example.test");
    expect(loginIdentityKey("ada@example.test")).not.toContain("ada@");
  }, 60_000);

  it("CR-48-1: ocho identidades a la vez no pierden incrementos", async () => {
    await createOwner("race@example.test");
    const outcomes = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        loginUser(
          prisma,
          { email: "race@example.test", password: `${PW}-no` },
          { ip: `198.51.100.${i + 1}`, userAgent: null, log },
        ).catch((e: unknown) => e),
      ),
    );
    const limited = outcomes.filter((e) => e instanceof RateLimitError);
    expect(limited).toHaveLength(3);
    const row = await prisma.rateLimit.findFirstOrThrow({
      where: { key: loginIdentityKey("race@example.test") },
    });
    expect(row.count).toBe(8);
  }, 60_000);

  it("CR-48-2: desactivar o borrar invalida todas las sesiones y no vuelven", async () => {
    const owner = await createOwner("toggle@example.test");
    const a = await createSession(prisma, { userId: owner.id, ip: SOCKET, userAgent: null });
    const b = await createSession(prisma, { userId: owner.id, ip: SOCKET, userAgent: null });
    expect(await readSession(prisma, a.token)).not.toBeNull();
    await prisma.user.update({ where: { id: owner.id }, data: { status: "disabled" } });
    expect(await readSession(prisma, a.token)).toBeNull();
    expect(await readSession(prisma, b.token)).toBeNull();
    expect(await prisma.session.count({ where: { userId: owner.id } })).toBe(0);
    await prisma.user.update({ where: { id: owner.id }, data: { status: "active" } });
    expect(await readSession(prisma, a.token)).toBeNull();
    expect(await readSession(prisma, b.token)).toBeNull();

    const c = await createSession(prisma, { userId: owner.id, ip: SOCKET, userAgent: null });
    const d = await createSession(prisma, { userId: owner.id, ip: SOCKET, userAgent: null });
    await prisma.user.update({ where: { id: owner.id }, data: { deletedAt: new Date() } });
    expect(await readSession(prisma, c.token)).toBeNull();
    expect(await prisma.session.count({ where: { userId: owner.id } })).toBe(0);
    await prisma.user.update({ where: { id: owner.id }, data: { deletedAt: null } });
    expect(await readSession(prisma, c.token)).toBeNull();
    expect(await readSession(prisma, d.token)).toBeNull();
    const fresh = await createSession(prisma, { userId: owner.id, ip: SOCKET, userAgent: null });
    expect(await readSession(prisma, fresh.token)).not.toBeNull();
  });

  it("CR-48-3: login y logout envían Cache-Control no-store", async () => {
    await createOwner("cache@example.test");
    const ok = await login(
      request("/api/v1/auth/login", { email: "cache@example.test", password: PW }),
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    const bad = await login(
      request("/api/v1/auth/login", { email: "cache@example.test", password: `${PW}-no` }),
    );
    expect(bad.status).toBe(401);
    expect(bad.headers.get("cache-control")).toBe("no-store");
    const out = await logout(request("/api/v1/auth/logout", undefined));
    expect(out.status).toBe(204);
    expect(out.headers.get("cache-control")).toBe("no-store");
  });
});
