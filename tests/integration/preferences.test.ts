import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ConflictError, ValidationError, toHttpError } from "@/core/errors";
import { createSession } from "@/server/auth/session";
import { loadPreferences, updatePreferences } from "@/server/preferences/preferences";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const APP = "http://127.0.0.1:3998";
let db: TestDatabase;
let prisma: PrismaClient;
let GET: (req: Request) => Promise<Response>;
let PATCH: (req: Request) => Promise<Response>;

beforeAll(async () => {
  db = await startTestDatabase();
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("APP_URL", APP);
  vi.stubEnv("NODE_ENV", "test");
  delete (globalThis as { prisma?: unknown }).prisma;
  ({ GET, PATCH } = await import("@/app/api/v1/preferences/route"));
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

let n = 0;
const user = () =>
  prisma.user.create({
    data: { email: `pref${++n}@test.local`, passwordHash: "x", displayName: "T" },
  });

const DEFAULTS = {
  theme: "system",
  accent: "indigo",
  appearanceStyle: "standard",
  locale: "es-ES",
  timezone: "Europe/Madrid",
  maxDesktops: 3,
  reducedMotion: false,
  reducedTransparency: false,
};

describe("servicio de preferencias (F1-12)", () => {
  it("sin fila devuelve los valores por defecto y no crea la fila al leer", async () => {
    const u = await user();
    expect(await loadPreferences(prisma, { userId: u.id })).toEqual(DEFAULTS);
    expect(await prisma.userPreference.count({ where: { userId: u.id } })).toBe(0);
  });

  it("guarda solo los campos enviados, cada uno en su columna", async () => {
    const u = await user();
    const ctx = { userId: u.id };
    await updatePreferences(prisma, ctx, { maxDesktops: 7, timezone: "UTC" });
    const p = await updatePreferences(prisma, ctx, {
      accent: "rose",
      appearanceStyle: "liquidGlass",
      reducedMotion: true,
      reducedTransparency: true,
    });
    expect(p).toEqual({
      ...DEFAULTS,
      accent: "rose",
      appearanceStyle: "liquidGlass",
      reducedMotion: true,
      reducedTransparency: true,
      maxDesktops: 7,
      timezone: "UTC",
    });
    const row = await prisma.userPreference.findUniqueOrThrow({ where: { userId: u.id } });
    expect(row).toMatchObject({
      accentColor: "rose",
      appearanceStyle: "liquidGlass",
      reducedTransparency: true,
      maxDesktops: 7,
    });
  });

  it("un valor no válido es 400 y no toca la BD", async () => {
    const u = await user();
    const ctx = { userId: u.id };
    await updatePreferences(prisma, ctx, { maxDesktops: 4 });
    for (const bad of [
      { maxDesktops: 0 },
      { maxDesktops: 11 },
      { accent: "magenta" },
      { timezone: "Mars/Olympus" },
      { maxDesktops: 5, userId: "otro" },
    ]) {
      await expect(updatePreferences(prisma, ctx, bad)).rejects.toBeInstanceOf(ValidationError);
    }
    expect((await loadPreferences(prisma, ctx)).maxDesktops).toBe(4);
  });

  it("bajar maxDesktops por debajo de los escritorios existentes es 409 (DSK-3)", async () => {
    const u = await user();
    const ctx = { userId: u.id };
    const five = { countDesktops: async () => 5 };
    await updatePreferences(prisma, ctx, { maxDesktops: 8 });
    const err = await updatePreferences(prisma, ctx, { maxDesktops: 4 }, five).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(toHttpError(err).status).toBe(409);
    expect((await loadPreferences(prisma, ctx)).maxDesktops).toBe(8);
    // Igual al número de escritorios, sí; por encima, también.
    expect((await updatePreferences(prisma, ctx, { maxDesktops: 5 }, five)).maxDesktops).toBe(5);
    expect((await updatePreferences(prisma, ctx, { maxDesktops: 10 }, five)).maxDesktops).toBe(10);
    // Sin tocar el límite no se cuenta nada.
    const never = { countDesktops: vi.fn(async () => 99) };
    await updatePreferences(prisma, ctx, { theme: "dark" }, never);
    expect(never.countDesktops).not.toHaveBeenCalled();
  });

  it("el enum de BD rechaza un estilo fuera de la lista y el default es 'standard'", async () => {
    const u = await user();
    const p = await prisma.userPreference.create({ data: { userId: u.id } });
    expect(p.appearanceStyle).toBe("standard");
    await expect(
      prisma.$executeRaw`UPDATE "UserPreference" SET "appearanceStyle" = 'glass' WHERE "userId" = ${u.id}::uuid`,
    ).rejects.toThrow(/invalid input value|22P02/i);
  });
});

async function sessionCookie(userId: string): Promise<string> {
  const s = await createSession(prisma, { userId, ip: null, userAgent: null });
  return `mlos_session=${s.token}`;
}

function patch(body: unknown, cookie?: string, extra: Record<string, string> = {}): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    origin: APP,
    host: new URL(APP).host,
    "x-requested-with": "myos",
    ...extra,
  };
  if (cookie) headers.cookie = cookie;
  return new Request(`${APP}/api/v1/preferences`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  });
}

describe("/api/v1/preferences (F1-12)", () => {
  it("sin sesión es 401 en GET y PATCH, sin datos", async () => {
    const r1 = await GET(new Request(`${APP}/api/v1/preferences`));
    expect(r1.status).toBe(401);
    expect(r1.headers.get("cache-control")).toBe("no-store");
    const r2 = await PATCH(patch({ theme: "dark" }));
    expect(r2.status).toBe(401);
    const forged = `mlos_session=${"a".repeat(43)}`;
    expect(
      (await GET(new Request(`${APP}/api/v1/preferences`, { headers: { cookie: forged } }))).status,
    ).toBe(401);
  });

  it("GET devuelve las de la sesión y PATCH guarda en BD y rehace las cookies", async () => {
    const u = await user();
    const cookie = await sessionCookie(u.id);
    const r1 = await GET(new Request(`${APP}/api/v1/preferences`, { headers: { cookie } }));
    expect(r1.status).toBe(200);
    expect(r1.headers.get("cache-control")).toBe("no-store");
    expect(await r1.json()).toEqual({ preferences: DEFAULTS });

    const r2 = await PATCH(
      patch(
        {
          theme: "light",
          appearanceStyle: "liquidGlass",
          maxDesktops: 6,
          reducedTransparency: true,
        },
        cookie,
      ),
    );
    expect(r2.status).toBe(200);
    expect(r2.headers.get("cache-control")).toBe("no-store");
    const setCookie = r2.headers.getSetCookie().join("\n");
    expect(setCookie).toMatch(/mlos-theme=light/);
    expect(setCookie).toMatch(/mlos-appearance-style=liquidGlass/);
    expect(setCookie).toMatch(/mlos-reduced-transparency=1/);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).not.toMatch(/Secure/i);
    const row = await prisma.userPreference.findUniqueOrThrow({ where: { userId: u.id } });
    expect(row).toMatchObject({
      theme: "light",
      appearanceStyle: "liquidGlass",
      maxDesktops: 6,
      reducedTransparency: true,
    });
  });

  it("PATCH no permite elegir otro usuario ni valores fuera de rango", async () => {
    const a = await user();
    const b = await user();
    const cookie = await sessionCookie(a.id);
    const r = await PATCH(patch({ userId: b.id, theme: "dark" }, cookie));
    expect(r.status).toBe(400);
    expect(await prisma.userPreference.count({ where: { userId: b.id } })).toBe(0);
    expect((await PATCH(patch({ maxDesktops: 11 }, cookie))).status).toBe(400);
    expect((await PATCH(patch({ accent: "#be123c" }, cookie))).status).toBe(400);
  });

  it("PATCH exige Origin exacto y X-Requested-With (D-036) antes de leer la sesión", async () => {
    const u = await user();
    const cookie = await sessionCookie(u.id);
    const evil = await PATCH(patch({ theme: "dark" }, cookie, { origin: "https://evil.example" }));
    expect(evil.status).toBe(403);
    const noXrw = patch({ theme: "dark" }, cookie);
    noXrw.headers.delete("x-requested-with");
    expect((await PATCH(noXrw)).status).toBe(403);
    expect(await prisma.userPreference.count({ where: { userId: u.id } })).toBe(0);
  });

  it("una sesión de una cuenta desactivada no lee ni escribe", async () => {
    const u = await user();
    const cookie = await sessionCookie(u.id);
    await prisma.user.update({ where: { id: u.id }, data: { status: "disabled" } });
    expect(
      (await GET(new Request(`${APP}/api/v1/preferences`, { headers: { cookie } }))).status,
    ).toBe(401);
    expect((await PATCH(patch({ theme: "dark" }, cookie))).status).toBe(401);
  });
});
