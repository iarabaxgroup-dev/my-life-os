import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hashSessionToken } from "@/server/auth/session";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const APP = "http://127.0.0.1:3998";
const PW = "fake-route-login-019";
let db: TestDatabase;
let prisma: PrismaClient;
let login: (req: Request) => Promise<Response>;
let logout: (req: Request) => Promise<Response>;
let me: (req: Request) => Promise<Response>;
let register: (req: Request) => Promise<Response>;
const out: string[] = [];

beforeAll(async () => {
  db = await startTestDatabase();
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("APP_URL", APP);
  vi.spyOn(process.stdout, "write").mockImplementation((c) => (out.push(String(c)), true));
  vi.spyOn(process.stderr, "write").mockImplementation((c) => (out.push(String(c)), true));
  ({ POST: register } = await import("@/app/api/v1/auth/register/route"));
  ({ POST: login } = await import("@/app/api/v1/auth/login/route"));
  ({ POST: logout } = await import("@/app/api/v1/auth/logout/route"));
  ({ GET: me } = await import("@/app/api/v1/auth/me/route"));
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  vi.restoreAllMocks();
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

const setupToken = () => /SETUP_TOKEN[^:]*: ([A-Za-z0-9_-]+)/.exec(out.join(""))?.[1] ?? "";

function jsonReq(path: string, body: unknown, extra: Record<string, string> = {}): Request {
  const req = new Request(`${APP}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: APP,
      "x-requested-with": "myos",
      ...extra,
    },
    body: JSON.stringify(body),
  });
  return req;
}

describe("rutas de sesión", () => {
  it("login sin origen → 403; credenciales malas → 401 sin la contraseña", async () => {
    const badOrigin = jsonReq(
      "/api/v1/auth/login",
      { email: "a@b.test", password: PW },
      {
        origin: "http://evil.test",
      },
    );
    expect((await login(badOrigin)).status).toBe(403);

    // El alta imprime el setupToken al comprobarlo. La primera petición lo genera.
    expect(
      (
        await register(
          jsonReq("/api/v1/auth/register", {
            email: "Owner@Route.test",
            password: PW,
            displayName: "Ruta",
          }),
        )
      ).status,
    ).toBe(403);
    const created = jsonReq("/api/v1/auth/register", {
      email: "Owner@Route.test",
      password: PW,
      displayName: "Ruta",
      setupToken: setupToken(),
    });
    Object.assign(created, { ip: "203.0.113.44" });
    expect((await register(created)).status).toBe(201);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "auth.register" } });
    expect(audit.ip).toBe("203.0.113.44");

    const wrong = await login(
      jsonReq("/api/v1/auth/login", { email: "owner@route.test", password: "no-es-la-clave" }),
    );
    const missing = await login(
      jsonReq("/api/v1/auth/login", { email: "otro@route.test", password: "no-es-la-clave" }),
    );
    expect(wrong.status).toBe(401);
    expect(missing.status).toBe(401);
    const wrongBody = await wrong.json();
    const missingBody = await missing.json();
    expect(wrongBody).toEqual(missingBody);
    expect(JSON.stringify(wrongBody)).not.toContain(PW);
    const text = JSON.stringify(await prisma.auditLog.findMany());
    expect(text).not.toContain(PW);
    expect(text).not.toContain("no-es-la-clave");
  });

  it("login pone la cookie, /me la lee y logout la invalida", async () => {
    const res = await login(
      jsonReq("/api/v1/auth/login", { email: "owner@route.test", password: PW }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("myos_session=");
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    expect(cookie.toLowerCase()).not.toContain("secure");
    const token = decodeURIComponent(/myos_session=([^;]+)/.exec(cookie)?.[1] ?? "");
    expect(token.length).toBeGreaterThan(20);
    const row = await prisma.session.findFirstOrThrow({
      where: { tokenHash: hashSessionToken(token) },
    });
    expect(row.tokenHash).not.toBe(token);

    const who = await me(
      new Request(`${APP}/api/v1/auth/me`, { headers: { cookie: `myos_session=${token}` } }),
    );
    expect(who.status).toBe(200);
    const body = await who.json();
    expect(body.user.email).toBe("owner@route.test");
    expect(body.spaces).toEqual([expect.objectContaining({ name: "Personal", role: "owner" })]);
    expect(JSON.stringify(body)).not.toContain("passwordHash");

    const outRes = await logout(
      jsonReq("/api/v1/auth/logout", {}, { cookie: `myos_session=${token}` }),
    );
    expect(outRes.status).toBe(204);
    expect(outRes.headers.get("set-cookie")?.toLowerCase()).toContain("max-age=0");
    const after = await me(
      new Request(`${APP}/api/v1/auth/me`, { headers: { cookie: `myos_session=${token}` } }),
    );
    expect(after.status).toBe(401);
  });
});
