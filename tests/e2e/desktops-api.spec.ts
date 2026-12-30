import { expect, test } from "@playwright/test";
import { newPrisma, seedAccount } from "../helpers/e2e-shell-seed";

const APP_ORIGIN = `http://127.0.0.1:${process.env.E2E_APP_PORT ?? "3100"}`;

function authHeaders(token: string, contentType = "application/json") {
  return {
    Origin: APP_ORIGIN,
    "X-Requested-With": "myos",
    "Content-Type": contentType,
    Cookie: `mlos_session=${token}`,
  };
}

test.describe("F2-02 API de escritorios (E2E)", () => {
  const email = "e2e-desktops@example.test";
  let userId: string | null = null;
  let sessionToken = "";

  test.beforeAll(async () => {
    const prisma = newPrisma();
    try {
      const seeded = await seedAccount(prisma, { email, spaceName: "Personal" });
      userId = seeded.userId;
      sessionToken = seeded.token;
      await prisma.userPreference.create({ data: { userId: seeded.userId } });
      if (!seeded.spaceId) throw new Error("Space personal no creado en seedAccount");
      const [general] = await prisma.$transaction([
        prisma.desktop.create({
          data: {
            spaceId: seeded.spaceId,
            userId: seeded.userId,
            name: "General",
            icon: "layout-grid",
            position: 0,
            isDefault: true,
          },
        }),
        prisma.desktop.create({
          data: {
            spaceId: seeded.spaceId,
            userId: seeded.userId,
            name: "Organización",
            icon: "calendar",
            position: 1,
            isDefault: false,
          },
        }),
        prisma.desktop.create({
          data: {
            spaceId: seeded.spaceId,
            userId: seeded.userId,
            name: "Personal",
            icon: "user",
            position: 2,
            isDefault: false,
          },
        }),
      ]);
      await prisma.userPreference.update({
        where: { userId: seeded.userId },
        data: { startDesktopId: general.id },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  test.afterAll(async () => {
    if (!userId) return;
    const prisma = newPrisma();
    try {
      await prisma.auditLog.deleteMany({ where: { userId } });
      await prisma.rateLimit.deleteMany({});
      await prisma.space.deleteMany({ where: { ownerId: userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    } finally {
      await prisma.$disconnect();
    }
  });

  test("ciclo completo: 3 por defecto, límite 409, crear, duplicar, reordenar, inicio, borrar y CSRF", async ({
    request,
  }) => {
    const HEADERS = authHeaders(sessionToken);

    // 1. Listar: 3 escritorios por defecto
    const list1 = await request.get("/api/v1/desktops", {
      headers: { Cookie: `mlos_session=${sessionToken}` },
    });
    expect(list1.status()).toBe(200);
    expect(list1.headers()["cache-control"]).toBe("no-store");
    const body1 = (await list1.json()) as {
      desktops: Array<{ id: string; name: string; isDefault: boolean; position: number }>;
      count: number;
      maxDesktops: number;
    };
    expect(body1.count).toBe(3);
    expect(body1.maxDesktops).toBe(3);
    expect(body1.desktops.map((d) => d.name)).toEqual(["General", "Organización", "Personal"]);

    // 2. Content-Type no-JSON → 415, :id no-UUID → 404 (CR77-2), sin cabecera CSRF → 403 (CR77-1)
    const badMedia = await request.post("/api/v1/desktops", {
      headers: authHeaders(sessionToken, "text/plain"),
      data: "hola",
    });
    expect(badMedia.status()).toBe(415);

    const invalidId = await request.get("/api/v1/desktops/no-es-uuid", {
      headers: { Cookie: `mlos_session=${sessionToken}` },
    });
    expect(invalidId.status()).toBe(404);

    const noCsrf = await request.post("/api/v1/desktops", {
      headers: {
        Origin: APP_ORIGIN,
        "Content-Type": "application/json",
        Cookie: `mlos_session=${sessionToken}`,
      },
      data: { name: "Bloqueado" },
    });
    expect(noCsrf.status()).toBe(403);

    // 3. Crear 4º con límite 3 → 409
    const overLimit = await request.post("/api/v1/desktops", {
      headers: HEADERS,
      data: { name: "Cuarto" },
    });
    expect(overLimit.status()).toBe(409);

    // 4. Subir límite a 5, crear y duplicar
    const prefRes = await request.patch("/api/v1/preferences", {
      headers: HEADERS,
      data: { maxDesktops: 5 },
    });
    expect(prefRes.status()).toBe(200);

    const createdRes = await request.post("/api/v1/desktops", {
      headers: HEADERS,
      data: { name: "Proyectos", icon: "folder" },
    });
    expect(createdRes.status()).toBe(201);
    const created = ((await createdRes.json()) as { desktop: { id: string; name: string } })
      .desktop;

    const dupRes = await request.post(`/api/v1/desktops/${created.id}/duplicate`, {
      headers: HEADERS,
      data: {},
    });
    expect(dupRes.status()).toBe(201);
    const dup = ((await dupRes.json()) as { desktop: { id: string; name: string } }).desktop;
    expect(dup.name).toBe("Proyectos (copia)");

    // 5. 6º escritorio con límite 5 → 409
    const sixth = await request.post("/api/v1/desktops", {
      headers: HEADERS,
      data: { name: "Sexto" },
    });
    expect(sixth.status()).toBe(409);

    // 6. Renombrar y marcar como inicio
    const patchRes = await request.patch(`/api/v1/desktops/${created.id}`, {
      headers: HEADERS,
      data: { name: "Estudio", isDefault: true },
    });
    expect(patchRes.status()).toBe(200);
    const patched = ((await patchRes.json()) as { desktop: { name: string; isDefault: boolean } })
      .desktop;
    expect(patched.name).toBe("Estudio");
    expect(patched.isDefault).toBe(true);

    // 7. Reordenar
    const ids = [
      dup.id,
      created.id,
      body1.desktops[2]!.id,
      body1.desktops[1]!.id,
      body1.desktops[0]!.id,
    ];
    const reorderRes = await request.patch("/api/v1/desktops/reorder", {
      headers: HEADERS,
      data: { ids },
    });
    expect(reorderRes.status()).toBe(200);
    const reordered = (
      (await reorderRes.json()) as { desktops: Array<{ id: string; position: number }> }
    ).desktops;
    expect(reordered.map((d) => d.id)).toEqual(ids);

    // 8. Borrar duplicado
    const delRes = await request.delete(`/api/v1/desktops/${dup.id}`, {
      headers: HEADERS,
    });
    expect(delRes.status()).toBe(200);

    const listFinal = await request.get("/api/v1/desktops", {
      headers: { Cookie: `mlos_session=${sessionToken}` },
    });
    expect(((await listFinal.json()) as { count: number }).count).toBe(4);
  });
});
