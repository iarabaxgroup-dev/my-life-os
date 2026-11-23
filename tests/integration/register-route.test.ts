import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hashSessionToken } from "@/server/auth/session";
import { stampSocketHeaders } from "@/server/http/socket-stamp";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";
import { startPwnedStub, type PwnedStub } from "../helpers/pwned-stub";

const APP = "http://127.0.0.1:3999";
const PW = "fake-route-pass-0123"; // valor de prueba
const BREACHED = "fake-breached-route-pass"; // solo existe en el doble local
const SOCKET = "203.0.113.10";
let db: TestDatabase;
let stub: PwnedStub;
let prisma: PrismaClient;
let POST: (req: Request) => Promise<Response>;
const out: string[] = [];

beforeAll(async () => {
  db = await startTestDatabase();
  stub = await startPwnedStub([BREACHED]);
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("APP_URL", APP);
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("PWNED_RANGE_URL", stub.url);
  vi.spyOn(process.stdout, "write").mockImplementation((c) => (out.push(String(c)), true));
  vi.spyOn(process.stderr, "write").mockImplementation((c) => (out.push(String(c)), true));
  delete (globalThis as { prisma?: unknown }).prisma;
  ({ POST } = await import("@/app/api/v1/auth/register/route"));
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  vi.restoreAllMocks();
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await stub?.stop();
  await db?.stop();
});

const setupToken = () => /SETUP_TOKEN[^:]*: ([A-Za-z0-9_-]+)/.exec(out.join(""))?.[1] ?? "";

const req = (body: unknown, headers: Record<string, string> = {}) => {
  const h = new Headers({
    "content-type": "application/json",
    origin: APP,
    host: new URL(APP).host,
    "x-requested-with": "myos",
    // El cliente no puede elegir la IP: esto tiene que ignorarse (D-023, sin proxy de confianza).
    "x-forwarded-for": "198.51.100.9",
    ...headers,
  });
  stampSocketHeaders(h, SOCKET);
  return new Request(`${APP}/api/v1/auth/register`, {
    method: "POST",
    headers: h,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
};

describe("POST /api/v1/auth/register", () => {
  it("sin Origin/X-Requested-With correctos → 403", async () => {
    const good = { email: "a@b.test", password: PW, displayName: "A" };
    expect((await POST(req(good, { origin: "http://evil.test" }))).status).toBe(403);
    expect((await POST(req(good, { "x-requested-with": "" }))).status).toBe(403);
    expect(await prisma.user.count()).toBe(0);
  });

  it("Host ajeno o Content-Type que no es JSON no crean usuario", async () => {
    const good = { email: "host@b.test", password: PW, displayName: "A" };
    const wrongHost = await POST(req(good, { host: "evil.test" }));
    expect(wrongHost.status).toBe(403);
    expect(await wrongHost.json()).toEqual({
      error: { code: "FORBIDDEN", message: "Petición no permitida" },
    });
    const forwarded = await POST(
      req(good, {
        host: "evil.test",
        "x-forwarded-host": new URL(APP).host,
        "x-forwarded-proto": "http",
        "x-myos-socket-ip": "10.0.0.8",
        "x-myos-socket-mac": "forged",
      }),
    );
    expect(forwarded.status).toBe(403);
    const text = await POST(req(good, { "content-type": "text/plain" }));
    expect(text.status).toBe(415);
    const textBody = await text.json();
    expect(textBody).toEqual({
      error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Esta operación solo acepta JSON" },
    });
    expect(JSON.stringify(textBody).includes(PW)).toBe(false);
    const early = await POST(
      req(good, { origin: "http://evil.test", "content-type": "text/plain" }),
    );
    expect(early.status).toBe(403);
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.rateLimit.count()).toBe(0);
  });

  it("JSON roto o entrada inválida → 400 sin eco de la contraseña", async () => {
    expect((await POST(req("{no-json"))).status).toBe(400);
    const res = await POST(req({ email: "mal", password: "fake-short", displayName: "" }));
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).toContain("VALIDATION_ERROR");
    expect(text).not.toContain("fake-short");
  });

  it("cuerpo demasiado grande → 413 (por Content-Length y por stream) sin parsear", async () => {
    const big = JSON.stringify({
      email: "a@b.test",
      password: PW,
      displayName: "x".repeat(20_000),
    });
    const r1 = await POST(req(big));
    expect(r1.status).toBe(413);
    expect((await r1.json()).error.code).toBe("PAYLOAD_TOO_LARGE");
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(big));
        c.close();
      },
    });
    const r2 = await POST(
      new Request(`${APP}/api/v1/auth/register`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: APP,
          host: new URL(APP).host,
          "x-requested-with": "myos",
        },
        body: stream,
        duplex: "half",
      } as RequestInit),
    );
    expect(r2.status).toBe(413);
    const r3 = await POST(req("{}", { "content-length": "99999999" }));
    expect(r3.status).toBe(413);
  });

  it("displayName con \\u0000 → 400, no 500 (QA-28-1)", async () => {
    const r = await POST(
      req({ email: "a@b.test", password: PW, displayName: "a\u0000b", setupToken: setupToken() }),
    );
    expect(r.status).toBe(400);
  });

  it("sin setupToken o incorrecto → 403", async () => {
    const base = { email: "a@b.test", password: PW, displayName: "A" };
    expect((await POST(req(base))).status).toBe(403);
    expect((await POST(req({ ...base, setupToken: "fake-wrong" }))).status).toBe(403);
    expect(await prisma.user.count()).toBe(0);
  });

  it("contraseña que el doble marca como filtrada → 400, sin usuario y sin mandarla", async () => {
    const r = await POST(
      req({ email: "a@b.test", password: BREACHED, displayName: "A", setupToken: setupToken() }),
    );
    expect(r.status).toBe(400);
    const text = await r.text();
    expect(text).toContain("otra contraseña");
    expect(text).not.toContain(BREACHED);
    expect(await prisma.user.count()).toBe(0);
    expect(stub.requests.length).toBeGreaterThan(0);
    for (const path of stub.requests) {
      expect(path).not.toContain(BREACHED);
      expect(path).toMatch(/\/[0-9A-Fa-f]{5}$/);
    }
  });

  it("primero → 201 sin hash en la respuesta; segundo → 403", async () => {
    expect(out.filter((l) => l.includes("SETUP_TOKEN"))).toHaveLength(1);
    const r1 = await POST(
      req({ email: "Owner@B.test", password: PW, displayName: "Owner", setupToken: setupToken() }),
    );
    expect(r1.status).toBe(201);
    expect(r1.headers.get("cache-control")).toBe("no-store");
    const j1 = await r1.json();
    expect(j1.user).toMatchObject({ email: "owner@b.test", displayName: "Owner" });
    expect(JSON.stringify(j1)).not.toMatch(/argon2|passwordHash/);
    const setCookie = r1.headers.getSetCookie().join("\n");
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(setCookie.toLowerCase()).not.toContain("secure");
    const token = /mlos_session=([^;\s]+)/.exec(setCookie)?.[1] ?? "";
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(j1)).not.toContain(token);
    const stored = await prisma.session.findFirstOrThrow();
    expect(stored.tokenHash).toBe(hashSessionToken(token));
    expect(stored.tokenHash).not.toContain(token);
    expect(stored.ip).toBe(SOCKET);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "auth.register" } });
    expect(audit.ip).toBe(SOCKET);
    expect(out.join("")).not.toContain(token);
    const r2 = await POST(
      req({ email: "otro@b.test", password: PW, displayName: "O", setupToken: setupToken() }),
    );
    expect(r2.status).toBe(403);
    expect(r2.headers.get("cache-control")).toBe("no-store");
    expect((await r2.json()).error.code).toBe("FORBIDDEN");
  });

  it("el token solo aparece en su propia línea de stdout", () => {
    const t = setupToken();
    const withToken = out
      .join("")
      .split("\n")
      .filter((l) => l.includes(t));
    expect(withToken).toHaveLength(1);
    expect(withToken[0]).toMatch(/^\[MY LIFE OS\] SETUP_TOKEN/);
  });

  it("nada de lo escrito en stdout/stderr contiene la contraseña", () => {
    expect(out.join("")).not.toContain(PW);
    expect(out.join("")).not.toContain("fake-short");
  });
});
