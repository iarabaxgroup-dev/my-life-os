import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/core/errors";
import { createSession, SESSION_COOKIE } from "@/server/auth/session";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const state = vi.hoisted(() => {
  const APP = "http://127.0.0.1:3999";
  const cookies = new Map<string, string>();
  const headerBag = new Map<string, string>();
  return {
    APP,
    cookies,
    countDesktops: vi.fn(async () => 0),
    resetRequest(opts?: { origin?: string; host?: string; session?: string }) {
      cookies.clear();
      headerBag.clear();
      headerBag.set("origin", opts?.origin ?? APP);
      headerBag.set("host", opts?.host ?? new URL(APP).host);
      if (opts?.session) cookies.set(SESSION_COOKIE, opts.session);
    },
    headerGet(name: string) {
      return headerBag.get(name.toLowerCase()) ?? null;
    },
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = state.cookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => {
      state.cookies.set(name, value);
    },
  }),
  headers: async () => ({
    get: (name: string) => state.headerGet(name),
  }),
}));

// savePreferences no inyecta el contador; envolvemos el default para poder probar el 409 (DSK-3).
vi.mock("@/server/preferences/preferences", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/preferences/preferences")>();
  return {
    ...actual,
    countDesktops: state.countDesktops,
    updatePreferences: (
      db: Parameters<typeof actual.updatePreferences>[0],
      ctx: Parameters<typeof actual.updatePreferences>[1],
      input: unknown,
      deps = { countDesktops: state.countDesktops },
    ) => actual.updatePreferences(db, ctx, input, deps),
  };
});

const APP = state.APP;

let db: TestDatabase;
let prisma: PrismaClient;
let setAppearance: typeof import("@/app/actions/appearance").setAppearance;
let savePreferences: typeof import("@/app/actions/appearance").savePreferences;

beforeAll(async () => {
  db = await startTestDatabase();
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("APP_URL", APP);
  vi.stubEnv("NODE_ENV", "test");
  delete (globalThis as { prisma?: unknown }).prisma;
  ({ setAppearance, savePreferences } = await import("@/app/actions/appearance"));
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  state.countDesktops.mockReset();
  state.countDesktops.mockResolvedValue(0);
  state.resetRequest();
  await prisma.$executeRawUnsafe(
    'TRUNCATE "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

let n = 0;
async function userWithSession() {
  const user = await prisma.user.create({
    data: { email: `act${++n}@test.local`, passwordHash: "x", displayName: "T" },
  });
  const session = await createSession(prisma, { userId: user.id, ip: null, userAgent: null });
  return { user, token: session.token };
}

describe("acciones de apariencia (CR59-1)", () => {
  it("input no válido: VALIDATION_ERROR y no escribe en BD (setAppearance y savePreferences)", async () => {
    const { user, token } = await userWithSession();
    state.resetRequest({ session: token });

    const fromAppearance = await setAppearance({ theme: "x", accent: "rose" });
    expect(fromAppearance).toEqual({
      ok: false,
      code: "VALIDATION_ERROR",
      details: expect.any(Array),
    });
    expect(await prisma.userPreference.findUnique({ where: { userId: user.id } })).toBeNull();

    const fromPrefs = await savePreferences({ maxDesktops: 11 });
    expect(fromPrefs).toEqual({ ok: false, code: "VALIDATION_ERROR", details: expect.any(Array) });
    expect(await prisma.userPreference.findUnique({ where: { userId: user.id } })).toBeNull();
  });

  it("savePreferences sin sesión: UNAUTHENTICATED y no escribe", async () => {
    const user = await prisma.user.create({
      data: { email: `anon${++n}@test.local`, passwordHash: "x", displayName: "T" },
    });
    state.resetRequest();

    const result = await savePreferences({ theme: "dark", accent: "rose" });
    expect(result).toEqual({ ok: false, code: "UNAUTHENTICATED" });
    expect(await prisma.userPreference.findUnique({ where: { userId: user.id } })).toBeNull();
    expect(await prisma.userPreference.count()).toBe(0);
  });

  it("bajar maxDesktops por debajo del contador inyectado: CONFLICT y no cambia la fila", async () => {
    const { user, token } = await userWithSession();
    state.resetRequest({ session: token });
    expect((await savePreferences({ maxDesktops: 8 })).ok).toBe(true);
    expect(
      (await prisma.userPreference.findUniqueOrThrow({ where: { userId: user.id } })).maxDesktops,
    ).toBe(8);

    state.countDesktops.mockResolvedValue(5);
    const result = await savePreferences({ maxDesktops: 4 });
    expect(result).toMatchObject({ ok: false, code: "CONFLICT" });
    expect(
      (await prisma.userPreference.findUniqueOrThrow({ where: { userId: user.id } })).maxDesktops,
    ).toBe(8);
  });

  it("input válido con sesión: ok true y queda la fila en BD", async () => {
    const { user, token } = await userWithSession();
    state.resetRequest({ session: token });

    const appearance = await setAppearance({ theme: "dark", accent: "emerald" });
    expect(appearance).toEqual({
      ok: true,
      data: { theme: "dark", accent: "emerald", appearanceStyle: "standard" },
    });
    expect(
      await prisma.userPreference.findUniqueOrThrow({ where: { userId: user.id } }),
    ).toMatchObject({
      theme: "dark",
      accentColor: "emerald",
    });

    const prefs = await savePreferences({
      theme: "light",
      appearanceStyle: "liquidGlass",
      maxDesktops: 6,
      reducedTransparency: true,
    });
    expect(prefs.ok).toBe(true);
    if (prefs.ok) {
      expect(prefs.data).toMatchObject({
        theme: "light",
        appearanceStyle: "liquidGlass",
        maxDesktops: 6,
        reducedTransparency: true,
      });
    }
    expect(
      await prisma.userPreference.findUniqueOrThrow({ where: { userId: user.id } }),
    ).toMatchObject({
      theme: "light",
      appearanceStyle: "liquidGlass",
      maxDesktops: 6,
      reducedTransparency: true,
    });
  });

  it("setAppearance guarda estilo y «Reducir transparencia» (F1-17) y no los toca si no vienen", async () => {
    const { user, token } = await userWithSession();
    state.resetRequest({ session: token });

    const on = await setAppearance({
      theme: "dark",
      accent: "rose",
      appearanceStyle: "liquidGlass",
      reducedTransparency: true,
    });
    expect(on).toEqual({
      ok: true,
      data: {
        theme: "dark",
        accent: "rose",
        appearanceStyle: "liquidGlass",
        reducedTransparency: true,
      },
    });
    expect(
      await prisma.userPreference.findUniqueOrThrow({ where: { userId: user.id } }),
    ).toMatchObject({ appearanceStyle: "liquidGlass", reducedTransparency: true });
    expect(state.cookies.get("mlos-appearance-style")).toBe("liquidGlass");
    expect(state.cookies.get("mlos-reduced-transparency")).toBe("1");

    // Sin esos campos (el ThemeSwitcher de F1-10) no se pisan.
    const keep = await setAppearance({ theme: "light", accent: "rose" });
    expect(keep).toEqual({
      ok: true,
      data: { theme: "light", accent: "rose", appearanceStyle: "liquidGlass" },
    });
    expect(
      await prisma.userPreference.findUniqueOrThrow({ where: { userId: user.id } }),
    ).toMatchObject({ appearanceStyle: "liquidGlass", reducedTransparency: true });
    expect(state.cookies.get("mlos-reduced-transparency")).toBe("1");

    const off = await setAppearance({
      theme: "light",
      accent: "rose",
      appearanceStyle: "standard",
      reducedTransparency: false,
    });
    expect(off.ok).toBe(true);
    expect(
      await prisma.userPreference.findUniqueOrThrow({ where: { userId: user.id } }),
    ).toMatchObject({ appearanceStyle: "standard", reducedTransparency: false });
    expect(state.cookies.get("mlos-reduced-transparency")).toBe("0");
  });

  it("setAppearance sin sesión: solo cookies, también con «Reducir transparencia»", async () => {
    state.resetRequest();
    const result = await setAppearance({
      theme: "dark",
      accent: "indigo",
      appearanceStyle: "liquidGlass",
      reducedTransparency: true,
    });
    expect(result.ok).toBe(true);
    expect(state.cookies.get("mlos-appearance-style")).toBe("liquidGlass");
    expect(state.cookies.get("mlos-reduced-transparency")).toBe("1");
    expect(await prisma.userPreference.count()).toBe(0);
  });

  it("reducedTransparency no booleano: VALIDATION_ERROR y no escribe", async () => {
    const { user, token } = await userWithSession();
    state.resetRequest({ session: token });
    for (const bad of ["true", 1, null]) {
      const r = await setAppearance({ theme: "dark", accent: "rose", reducedTransparency: bad });
      expect(r).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    }
    expect(await prisma.userPreference.findUnique({ where: { userId: user.id } })).toBeNull();
  });

  it("un Origin ajeno sigue lanzando (guardia) y no escribe", async () => {
    const { user, token } = await userWithSession();
    state.resetRequest({ origin: "http://evil.test", session: token });

    await expect(setAppearance({ theme: "dark", accent: "rose" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(savePreferences({ theme: "dark", accent: "rose" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(await prisma.userPreference.findUnique({ where: { userId: user.id } })).toBeNull();
  });
});
