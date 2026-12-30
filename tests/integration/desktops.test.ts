import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors";
import {
  createDesktop,
  deleteDesktop,
  duplicateDesktop,
  getDesktop,
  listDesktops,
  reorderDesktops,
  updateDesktop,
} from "@/modules/desktops";
import { createInvitation } from "@/server/auth/invitations";
import { registerFirstUser, registerWithInvitation } from "@/server/auth/register";
import { createSession, SESSION_COOKIE } from "@/server/auth/session";
import { SetupTokenStore } from "@/server/auth/setup-token";
import { updatePreferences } from "@/server/preferences/preferences";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const APP_URL = "http://127.0.0.1:3000";

let db: TestDatabase;
let prisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("APP_URL", APP_URL);
  vi.stubEnv("NODE_ENV", "test");
  delete (globalThis as { prisma?: unknown }).prisma;
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Desktop", "Invitation", "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

async function registerOwner(email = "owner@example.test") {
  const setup = new SetupTokenStore();
  setup.ensure();
  const token = setup.peek()!;
  return registerFirstUser(
    prisma,
    {
      email,
      password: "PasswordSegura!2026#A",
      displayName: "Owner",
      setupToken: token,
    },
    undefined,
    setup,
    { isBreached: async () => false },
  );
}

async function registerMember(ownerId: string, email = "member@example.test") {
  const inv = await createInvitation(prisma, ownerId, { email }, { ip: null });
  const res = await registerWithInvitation(
    prisma,
    {
      email,
      password: "PasswordSegura!2026#B",
      displayName: "Member",
      invitationToken: inv.token,
    },
    undefined,
    { isBreached: async () => false },
  );
  return res.user;
}

function apiReq(
  url: string,
  method: string,
  cookie: string | null,
  body?: unknown,
  headersExtra: Record<string, string> = {},
): Request {
  const headers: Record<string, string> = {
    Host: "127.0.0.1:3000",
    Origin: APP_URL,
    "X-Requested-With": "myos",
    "Content-Type": "application/json",
    ...headersExtra,
  };
  if (cookie) headers.Cookie = `${SESSION_COOKIE}=${cookie}`;
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("F2-02 Modelo y servicio de escritorios", () => {
  it("crea los 3 escritorios por defecto al registrarse (primer usuario e invitado)", async () => {
    const owner = await registerOwner();
    const ownerList = await listDesktops(prisma, { userId: owner.id });
    expect(ownerList.count).toBe(3);
    expect(ownerList.maxDesktops).toBe(3);
    expect(ownerList.desktops.map((d) => [d.name, d.position, d.isDefault])).toEqual([
      ["General", 0, true],
      ["Organización", 1, false],
      ["Personal", 2, false],
    ]);
    const ownerPref = await prisma.userPreference.findUniqueOrThrow({
      where: { userId: owner.id },
    });
    expect(ownerPref.startDesktopId).toBe(ownerList.desktops[0]!.id);

    const member = await registerMember(owner.id);
    const memberList = await listDesktops(prisma, { userId: member.id });
    expect(memberList.count).toBe(3);
    expect(memberList.desktops.map((d) => d.name)).toEqual(["General", "Organización", "Personal"]);
    expect(memberList.desktops[0]!.isDefault).toBe(true);
  });

  it("impone el límite en servidor (límite+1 → 409) y al bajar maxDesktops", async () => {
    const owner = await registerOwner();
    const ctx = { userId: owner.id };

    // Con límite por defecto (3) y 3 escritorios creados, el 4º devuelve 409.
    await expect(createDesktop(prisma, ctx, { name: "Cuarto" })).rejects.toBeInstanceOf(
      ConflictError,
    );
    const list3 = await listDesktops(prisma, ctx);
    await expect(duplicateDesktop(prisma, ctx, list3.desktops[0]!.id)).rejects.toBeInstanceOf(
      ConflictError,
    );

    // Subir límite a 4 permite crear 1 más, pero el 5º vuelve a dar 409.
    await updatePreferences(prisma, ctx, { maxDesktops: 4 });
    const created = await createDesktop(prisma, ctx, { name: "Cuarto", icon: "star" });
    expect(created.position).toBe(3);
    expect(created.isDefault).toBe(false);

    await expect(createDesktop(prisma, ctx, { name: "Quinto" })).rejects.toBeInstanceOf(
      ConflictError,
    );

    // Bajar maxDesktops por debajo de los 4 activos devuelve 409 (DSK-3 real).
    await expect(updatePreferences(prisma, ctx, { maxDesktops: 3 })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it("prueba de concurrencia real: 8 creaciones simultáneas respetan el límite exacto sin pasarse", async () => {
    const owner = await registerOwner();
    const ctx = { userId: owner.id };
    await updatePreferences(prisma, ctx, { maxDesktops: 5 });

    // Ya hay 3 escritorios; quedan exactamente 2 huecos. Lanzamos 8 creaciones en paralelo.
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => createDesktop(prisma, ctx, { name: `Concurrente ${i}` })),
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(2);
    expect(rejected).toHaveLength(6);
    for (const r of rejected) {
      expect(r.status === "rejected" && r.reason).toBeInstanceOf(ConflictError);
    }

    const finalList = await listDesktops(prisma, ctx);
    expect(finalList.count).toBe(5);
  });

  it("CRUD completo: renombrar, duplicar, reordenar, marcar inicio, borrar lógico y proteger el último", async () => {
    const owner = await registerOwner();
    const ctx = { userId: owner.id };
    await updatePreferences(prisma, ctx, { maxDesktops: 5 });

    const initial = await listDesktops(prisma, ctx);
    const [general, org, personal] = initial.desktops;

    // Renombrar y marcar `Organización` como inicio
    const renamed = await updateDesktop(prisma, ctx, org!.id, {
      name: "Trabajo",
      isDefault: true,
    });
    expect(renamed.name).toBe("Trabajo");
    expect(renamed.isDefault).toBe(true);
    expect((await getDesktop(prisma, ctx, general!.id)).isDefault).toBe(false);
    expect(
      (await prisma.userPreference.findUniqueOrThrow({ where: { userId: owner.id } }))
        .startDesktopId,
    ).toBe(org!.id);

    // No se puede desmarcar el único inicio
    await expect(updateDesktop(prisma, ctx, org!.id, { isDefault: false })).rejects.toBeInstanceOf(
      ValidationError,
    );

    // Duplicar `Trabajo`
    const dup = await duplicateDesktop(prisma, ctx, org!.id);
    expect(dup.name).toBe("Trabajo (copia)");
    expect(dup.isDefault).toBe(false);
    expect(dup.position).toBe(3);

    // Reordenar los 4 escritorios
    const reordered = await reorderDesktops(prisma, ctx, {
      ids: [dup.id, personal!.id, org!.id, general!.id],
    });
    expect(reordered.map((d) => [d.id, d.position])).toEqual([
      [dup.id, 0],
      [personal!.id, 1],
      [org!.id, 2],
      [general!.id, 3],
    ]);

    // Borrar el escritorio marcado como inicio promociona al primero restante
    const del = await deleteDesktop(prisma, ctx, org!.id);
    expect(del.deletedId).toBe(org!.id);
    expect(del.promotedDefaultId).toBe(dup.id);
    expect((await getDesktop(prisma, ctx, dup.id)).isDefault).toBe(true);
    await expect(getDesktop(prisma, ctx, org!.id)).rejects.toBeInstanceOf(NotFoundError);

    // Borrar hasta dejar 1 y comprobar que el último no se puede borrar (409)
    await deleteDesktop(prisma, ctx, personal!.id);
    await deleteDesktop(prisma, ctx, general!.id);
    await expect(deleteDesktop(prisma, ctx, dup.id)).rejects.toBeInstanceOf(ConflictError);

    // Comprobar AuditLog
    const actions = (
      await prisma.auditLog.findMany({
        where: { userId: owner.id, entityType: "Desktop" },
        select: { action: true },
      })
    ).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "desktop.default_changed",
        "desktop.duplicated",
        "desktop.reordered",
        "desktop.deleted",
      ]),
    );
  });

  it("aislamiento D-022 (escritorio ajeno → 404) y handlers HTTP (CSRF D-036, 401, no-store)", async () => {
    const owner = await registerOwner();
    const member = await registerMember(owner.id);
    const ownerDesktop = (await listDesktops(prisma, { userId: owner.id })).desktops[0]!;
    const memberDesktops = (await listDesktops(prisma, { userId: member.id })).desktops;

    // Aislamiento de servicio: usuario B sobre escritorio de A → 404 siempre
    await expect(getDesktop(prisma, { userId: member.id }, ownerDesktop.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      updateDesktop(prisma, { userId: member.id }, ownerDesktop.id, { name: "Hack" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      duplicateDesktop(prisma, { userId: member.id }, ownerDesktop.id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      deleteDesktop(prisma, { userId: member.id }, ownerDesktop.id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      reorderDesktops(
        prisma,
        { userId: member.id },
        {
          ids: [ownerDesktop.id, memberDesktops[0]!.id, memberDesktops[1]!.id],
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Handlers HTTP
    const routeRoot = await import("@/app/api/v1/desktops/route");
    const routeById = await import("@/app/api/v1/desktops/[id]/route");
    const routeDup = await import("@/app/api/v1/desktops/[id]/duplicate/route");
    const routeReorder = await import("@/app/api/v1/desktops/reorder/route");

    // Sin sesión → 401 + Cache-Control: no-store
    const unauth = await routeRoot.GET(apiReq(`${APP_URL}/api/v1/desktops`, "GET", null));
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("cache-control")).toBe("no-store");

    const { token } = await createSession(prisma, { userId: member.id, ip: null, userAgent: null });

    // Sin X-Requested-With → 403 (D-036)
    const noCsrf = await routeRoot.POST(
      new Request(`${APP_URL}/api/v1/desktops`, {
        method: "POST",
        headers: {
          Host: "127.0.0.1:3000",
          Origin: APP_URL,
          "Content-Type": "application/json",
          Cookie: `${SESSION_COOKIE}=${token}`,
        },
        body: JSON.stringify({ name: "Test" }),
      }),
    );
    expect(noCsrf.status).toBe(403);

    // CR77-2: :id no-UUID en ruta devuelve 404 indistinguible (D-022)
    const invalidPathId = await routeById.GET(
      apiReq(`${APP_URL}/api/v1/desktops/not-a-uuid`, "GET", token),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );
    expect(invalidPathId.status).toBe(404);

    // Ajeno vía HTTP → 404
    const foreignGet = await routeById.GET(
      apiReq(`${APP_URL}/api/v1/desktops/${ownerDesktop.id}`, "GET", token),
      { params: Promise.resolve({ id: ownerDesktop.id }) },
    );
    expect(foreignGet.status).toBe(404);
    expect(foreignGet.headers.get("cache-control")).toBe("no-store");

    const foreignDup = await routeDup.POST(
      apiReq(`${APP_URL}/api/v1/desktops/${ownerDesktop.id}/duplicate`, "POST", token),
      { params: Promise.resolve({ id: ownerDesktop.id }) },
    );
    expect(foreignDup.status).toBe(404);

    // Reorder propio vía HTTP → 200
    const reordered = await routeReorder.PATCH(
      apiReq(`${APP_URL}/api/v1/desktops/reorder`, "PATCH", token, {
        ids: [memberDesktops[2]!.id, memberDesktops[1]!.id, memberDesktops[0]!.id],
      }),
    );
    expect(reordered.status).toBe(200);
    expect(reordered.headers.get("cache-control")).toBe("no-store");
  });
});
