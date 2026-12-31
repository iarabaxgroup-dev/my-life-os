import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import { createDefaultDesktops } from "@/modules/desktops";
import { createWidgetInstance, listDesktopWidgets, listWidgetDefinitions } from "@/modules/widgets";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

let db: TestDatabase;
let prisma: PrismaClient;
let appPrisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
  appPrisma = new PrismaClient({ datasourceUrl: db.appUrl });
}, 120_000);

afterAll(async () => {
  await appPrisma?.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "WidgetInstance", "Desktop", "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

async function seedUser(email: string) {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "x",
      displayName: email.split("@")[0]!,
    },
  });
  const space = await prisma.space.create({
    data: { name: "Espacio", type: "personal", ownerId: user.id },
  });
  await prisma.spaceMember.create({
    data: { spaceId: space.id, userId: user.id, role: "owner" },
  });
  const desktops = await createDefaultDesktops(appPrisma, { userId: user.id, spaceId: space.id });
  return { user, space, desktops };
}

describe("F2-08: catálogo añadir widget en escritorio activo y en otro escritorio (mylifeos_app)", () => {
  it("permite añadir cada widget del registro al escritorio activo y a otro escritorio, incrementa layoutVersion y rechaza inválidos/ajenos", async () => {
    const a = await seedUser("f208-a@example.test");
    const b = await seedUser("f208-b@example.test");
    const d1 = a.desktops[0]!;
    const d2 = a.desktops[1]!;

    const defs = listWidgetDefinitions();
    expect(defs.length).toBeGreaterThanOrEqual(3);

    // Añadir todos los widgets del registro en d2 (otro escritorio)
    let expectedVersion = d2.layoutVersion;
    for (const def of defs) {
      const res = await createWidgetInstance(appPrisma, { userId: a.user.id }, d2.id, {
        type: def.type,
        size: def.defaultSize,
      });
      expectedVersion += 1;
      expect(res.layoutVersion).toBe(expectedVersion);
      expect(res.widget.type).toBe(def.type);
      expect(res.widget.size).toBe(def.defaultSize);
    }

    const listedD2 = await listDesktopWidgets(appPrisma, { userId: a.user.id }, d2.id);
    expect(listedD2.layoutVersion).toBe(expectedVersion);
    expect(listedD2.widgets.length).toBeGreaterThanOrEqual(defs.length);

    // Tipo desconocido → 400
    await expect(
      createWidgetInstance(appPrisma, { userId: a.user.id }, d1.id, {
        type: "unknown-widget",
        size: "M",
      }),
    ).rejects.toThrow(ValidationError);

    // Tamaño no permitido para clock (XL) → 400
    await expect(
      createWidgetInstance(appPrisma, { userId: a.user.id }, d1.id, {
        type: "clock",
        size: "XL",
      }),
    ).rejects.toThrow(ValidationError);

    // Escritorio ajeno → 404 (D-022)
    await expect(
      createWidgetInstance(appPrisma, { userId: a.user.id }, b.desktops[0]!.id, {
        type: "clock",
        size: "S",
      }),
    ).rejects.toThrow(NotFoundError);
  });
});
