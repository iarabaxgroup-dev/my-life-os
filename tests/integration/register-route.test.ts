import { PrismaClient } from "@prisma/client";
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

  it("primero → 201 sin hash en la respuesta; segundo → 403", async () => {
    const r1 = await POST(req({ email: "Owner@B.test", password: PW, displayName: "Owner" }));
    expect(r1.status).toBe(201);
    const j1 = await r1.json();
    expect(j1.user).toMatchObject({ email: "owner@b.test", displayName: "Owner" });
    expect(JSON.stringify(j1)).not.toMatch(/argon2|passwordHash/);
    const r2 = await POST(req({ email: "otro@b.test", password: PW, displayName: "O" }));
    expect(r2.status).toBe(403);
    expect((await r2.json()).error.code).toBe("FORBIDDEN");
  });

  it("nada de lo escrito en stdout/stderr contiene la contraseña", () => {
    expect(out.join("")).not.toContain(PW);
    expect(out.join("")).not.toContain("fake-short");
  });
});
