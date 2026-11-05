import { PrismaClient } from "@prisma/client";
import { hashSessionToken } from "@/server/auth/session";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const APP = "http://127.0.0.1:3999";
const PW = "fake-route-pass-0123"; // valor de prueba
let db: TestDatabase;
let prisma: PrismaClient;
let POST: (req: Request) => Promise<Response>;
const out: string[] = [];

beforeAll(async () => {
  db = await startTestDatabase();
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("APP_URL", APP);
  vi.spyOn(process.stdout, "write").mockImplementation((c) => (out.push(String(c)), true));
  vi.spyOn(process.stderr, "write").mockImplementation((c) => (out.push(String(c)), true));
  ({ POST } = await import("@/app/api/v1/auth/register/route"));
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

const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${APP}/api/v1/auth/register`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: APP,
      "x-requested-with": "myos",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("POST /api/v1/auth/register", () => {
  it("sin Origin/X-Requested-With correctos → 403", async () => {
    const good = { email: "a@b.test", password: PW, displayName: "A" };
    expect((await POST(req(good, { origin: "http://evil.test" }))).status).toBe(403);
    expect((await POST(req(good, { "x-requested-with": "" }))).status).toBe(403);
    expect(await prisma.user.count()).toBe(0);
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
        headers: { "content-type": "application/json", origin: APP, "x-requested-with": "myos" },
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

  it("primero → 201 sin hash en la respuesta; segundo → 403", async () => {
    expect(out.filter((l) => l.includes("SETUP_TOKEN"))).toHaveLength(1);
    const r1 = await POST(
      req({ email: "Owner@B.test", password: PW, displayName: "Owner", setupToken: setupToken() }),
    );
    expect(r1.status).toBe(201);
    const cookie = r1.headers.get("set-cookie") ?? "";
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    const sessionToken = /myos_session=([^;]+)/.exec(cookie)?.[1] ?? "";
    const stored = await prisma.session.findFirstOrThrow();
    expect(stored.tokenHash).toBe(hashSessionToken(decodeURIComponent(sessionToken)));
    expect(stored.tokenHash).not.toBe(sessionToken);
    const j1 = await r1.json();
    expect(j1.user).toMatchObject({ email: "owner@b.test", displayName: "Owner" });
    expect(JSON.stringify(j1)).not.toMatch(/argon2|passwordHash/);
    const r2 = await POST(
      req({ email: "otro@b.test", password: PW, displayName: "O", setupToken: setupToken() }),
    );
    expect(r2.status).toBe(403);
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
