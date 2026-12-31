import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/auth/session";
import { deactivateAccount, retireAccount } from "@/server/auth/account-state";
import { FALLBACK_SPACE_NAME, activeSpaceName } from "@/server/spaces/active-space";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

// F1-11 (D-037). Requisitos 1, 2, 6 y 7 de CR con PostgreSQL efímero y datos sintéticos.

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined),
  }),
}));
class RedirectSignal extends Error {
  constructor(public readonly to: string) {
    super(`redirect:${to}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new RedirectSignal(to);
  },
}));

let db: TestDatabase;
let prisma: PrismaClient;
let requireShellSession: () => Promise<{ userId: string }>;

beforeAll(async () => {
  db = await startTestDatabase();
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("NODE_ENV", "test");
  delete (globalThis as { prisma?: unknown }).prisma;
  ({ requireShellSession } = await import("@/server/auth/shell-session"));
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  cookieJar.clear();
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

async function makeUser(email: string, spaceName: string | null, member = true) {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "x",
      displayName: email.split("@")[0]!,
      passwordNormalization: "nfc",
    },
  });
  if (spaceName === null) return { user, space: null };
  const space = await prisma.space.create({
    data: { name: spaceName, type: "personal", ownerId: user.id },
  });
  if (member) {
    await prisma.spaceMember.create({
      data: { spaceId: space.id, userId: user.id, role: "owner" },
    });
  }
  return { user, space };
}

async function sessionFor(userId: string, now?: Date): Promise<string> {
  const { token } = await createSession(prisma, { userId, ip: null, userAgent: null, now });
  return token;
}

async function shellAs(token: string | null) {
  if (token) cookieJar.set("mlos_session", token);
  else cookieJar.delete("mlos_session");
  return requireShellSession().then(
    (s) => ({ ok: true as const, userId: s.userId }),
    (err: unknown) => {
      if (err instanceof RedirectSignal) return { ok: false as const, to: err.to };
      throw err;
    },
  );
}

describe("nombre del Space activo (requisito 1)", () => {
  it("sale del userId de la sesión, nunca del primer Space de la tabla", async () => {
    // A se crea antes: su Space es «el primero de la tabla».
    const a = await makeUser("a@example.test", "Espacio de A");
    const b = await makeUser("b@example.test", "Espacio de B");
    expect(await activeSpaceName(prisma, b.user.id)).toBe("Espacio de B");
    expect(await activeSpaceName(prisma, a.user.id)).toBe("Espacio de A");
  });

  it("«Personal» si el nombre está vacío, si falta el Space, si está borrado o sin membresía", async () => {
    const empty = await makeUser("e@example.test", "   ");
    const none = await makeUser("n@example.test", null);
    const gone = await makeUser("g@example.test", "Borrado");
    await prisma.space.update({ where: { id: gone.space!.id }, data: { deletedAt: new Date() } });
    const orphan = await makeUser("o@example.test", "Sin miembro", false);
    for (const u of [empty, none, gone, orphan]) {
      expect(await activeSpaceName(prisma, u.user.id)).toBe(FALLBACK_SPACE_NAME);
    }
    expect(await activeSpaceName(prisma, "no-es-uuid")).toBe(FALLBACK_SPACE_NAME);
  });

  it("devuelve el texto tal cual (el escape es de React), sin leer otro Space", async () => {
    const xss = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    const u = await makeUser("x@example.test", xss);
    expect(await activeSpaceName(prisma, u.user.id)).toBe(xss);
  });

  it("un Space compartido ajeno donde soy miembro no sustituye al personal", async () => {
    const a = await makeUser("a2@example.test", "Personal de A");
    const b = await makeUser("b2@example.test", "Personal de B");
    const shared = await prisma.space.create({
      data: { name: "Compartido de A", type: "shared", ownerId: a.user.id },
    });
    await prisma.spaceMember.create({
      data: { spaceId: shared.id, userId: b.user.id, role: "viewer" },
    });
    expect(await activeSpaceName(prisma, b.user.id)).toBe("Personal de B");
  });
});

describe("sesión del shell = readSession (requisito 2)", () => {
  it("una sesión vigente entra; sin cookie, con forma válida sin fila o basura, va a /login", async () => {
    const u = await makeUser("s@example.test", "Personal");
    const token = await sessionFor(u.user.id);
    expect(await shellAs(token)).toEqual({ ok: true, userId: u.user.id });
    expect(await shellAs(null)).toEqual({ ok: false, to: "/login" });
    expect(await shellAs("c".repeat(43))).toEqual({ ok: false, to: "/login" });
    expect(await shellAs("no-es-token")).toEqual({ ok: false, to: "/login" });
  });

  it("caducada o revocada no vale", async () => {
    const u = await makeUser("c@example.test", "Personal");
    const old = await sessionFor(u.user.id, new Date(Date.now() - 31 * 24 * 3600 * 1000));
    expect(await shellAs(old)).toEqual({ ok: false, to: "/login" });
    const revoked = await sessionFor(u.user.id);
    await prisma.session.deleteMany({ where: { userId: u.user.id } });
    expect(await shellAs(revoked)).toEqual({ ok: false, to: "/login" });
  });

  it("cuenta desactivada o borrada no vale y sus sesiones no vuelven", async () => {
    const d = await makeUser("d@example.test", "Personal");
    const tokenD = await sessionFor(d.user.id);
    await deactivateAccount(prisma, d.user.id);
    expect(await shellAs(tokenD)).toEqual({ ok: false, to: "/login" });
    expect(await prisma.session.count({ where: { userId: d.user.id } })).toBe(0);

    const r = await makeUser("r@example.test", "Personal");
    const tokenR = await sessionFor(r.user.id);
    await retireAccount(prisma, r.user.id);
    expect(await shellAs(tokenR)).toEqual({ ok: false, to: "/login" });

    // Aunque la fila de sesión siguiera (el estado cambia por fuera del trigger), readSession la rechaza.
    const x = await makeUser("x2@example.test", "Personal");
    const tokenX = await sessionFor(x.user.id);
    await prisma.$executeRawUnsafe('ALTER TABLE "User" DISABLE TRIGGER USER');
    try {
      await prisma.user.update({ where: { id: x.user.id }, data: { status: "disabled" } });
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE "User" ENABLE TRIGGER USER');
    }
    expect(await shellAs(tokenX)).toEqual({ ok: false, to: "/login" });
  });
});

describe("el diff del shell no abre caminos nuevos (requisitos 1, 4 y 6)", () => {
  const root = path.resolve("src");
  function files(dir: string): string[] {
    // Recorrido fijo del árbol del repo, no entrada de usuarios.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      return statSync(full).isDirectory() ? files(full) : [full];
    });
  }
  const shellFiles = [
    ...files(path.join(root, "app", "(app)")),
    ...files(path.join(root, "ui", "shell")),
    path.join(root, "server", "spaces", "active-space.ts"),
    path.join(root, "server", "auth", "shell-session.ts"),
  ];

  it("sin HTML interpolado, sin acciones de servidor, sin query ni next/returnTo", () => {
    expect(shellFiles.length).toBeGreaterThanOrEqual(11);
    for (const file of shellFiles) {
      // Solo el código: los comentarios pueden nombrar lo que no se hace.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const src = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "")
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
      expect(src, file).not.toContain("dangerouslySetInnerHTML");
      expect(src, file).not.toMatch(/["']use server["']/);
      expect(src, file).not.toMatch(/searchParams|useSearchParams/);
      expect(src, file).not.toMatch(/\breturnTo\b|[?&]next=/);
      expect(src, file).not.toMatch(/<script/);
    }
  });

  // F1-11 no añade rutas /api. Desde F1-12 existe `/api/v1/preferences`, que no es del shell:
  // cualquier otra ruta nueva tiene que decidirse y entrar en esta lista a propósito.
  it("el shell no añade rutas /api (solo las de auth y la de preferencias de F1-12)", () => {
    const api = files(path.join(root, "app", "api")).map((f) => path.relative(root, f));
    expect(api.sort()).toEqual([
      "app/api/v1/admin/invitations/[id]/route.ts",
      "app/api/v1/admin/invitations/route.ts",
      "app/api/v1/auth/login/route.ts",
      "app/api/v1/auth/logout/route.ts",
      "app/api/v1/auth/me/route.ts",
      "app/api/v1/auth/password/route.ts",
      "app/api/v1/auth/recover/route.ts",
      "app/api/v1/auth/recovery-codes/route.ts",
      "app/api/v1/auth/register/route.ts",
      "app/api/v1/auth/sessions/[id]/route.ts",
      "app/api/v1/auth/sessions/route.ts",
      "app/api/v1/calendar/events/[id]/route.ts",
      "app/api/v1/calendar/events/route.ts",
      "app/api/v1/categories/[id]/route.ts",
      "app/api/v1/categories/route.ts",
      "app/api/v1/desktops/[id]/duplicate/route.ts",
      "app/api/v1/desktops/[id]/layout/route.ts",
      "app/api/v1/desktops/[id]/route.ts",
      "app/api/v1/desktops/[id]/snapshots/[sid]/restore/route.ts",
      "app/api/v1/desktops/[id]/snapshots/route.ts",
      "app/api/v1/desktops/[id]/widgets/route.ts",
      "app/api/v1/desktops/reorder/route.ts",
      "app/api/v1/desktops/route.ts",
      "app/api/v1/files/[id]/route.ts",
      "app/api/v1/files/route.ts",
      "app/api/v1/goals/[id]/links/[linkId]/route.ts",
      "app/api/v1/goals/[id]/links/route.ts",
      "app/api/v1/goals/[id]/route.ts",
      "app/api/v1/goals/route.ts",
      "app/api/v1/habits/[id]/logs/route.ts",
      "app/api/v1/habits/[id]/route.ts",
      "app/api/v1/habits/route.ts",
      "app/api/v1/notes/[id]/route.ts",
      "app/api/v1/notes/route.ts",
      "app/api/v1/notifications/[id]/read/route.ts",
      "app/api/v1/notifications/preferences/route.ts",
      "app/api/v1/notifications/read-all/route.ts",
      "app/api/v1/notifications/route.ts",
      "app/api/v1/preferences/route.ts",
      "app/api/v1/projects/[id]/route.ts",
      "app/api/v1/projects/route.ts",
      "app/api/v1/reminders/[id]/route.ts",
      "app/api/v1/reminders/route.ts",
      "app/api/v1/tags/[id]/route.ts",
      "app/api/v1/tags/route.ts",
      "app/api/v1/tasks/[id]/route.ts",
      "app/api/v1/tasks/route.ts",
      "app/api/v1/templates/[id]/apply/route.ts",
      "app/api/v1/templates/[id]/route.ts",
      "app/api/v1/templates/route.ts",
      "app/api/v1/widgets/[id]/reset/route.ts",
      "app/api/v1/widgets/[id]/route.ts",
    ]);
  });
});
