import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  applyDesktopTemplate,
  createDefaultDesktops,
  createDesktop,
  createDesktopTemplate,
  deleteDesktopTemplate,
  listDesktopSnapshots,
  listDesktopTemplates,
} from "@/modules/desktops";
import { listDesktopWidgets } from "@/modules/widgets";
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
    'TRUNCATE "DesktopTemplate", "DesktopSnapshot", "WidgetInstance", "Desktop", "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

async function seedUser(email: string) {
  const user = await prisma.user.create({
    data: { email, passwordHash: "x", displayName: email.split("@")[0]! },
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

describe("F2-10: plantillas de sistema y propias bajo mylifeos_app", () => {
  it("siembra idempotentemente las 5 plantillas de sistema, guarda/aplica/elimina plantillas propias y crea instantánea previa", async () => {
    const a = await seedUser("f210-a@example.test");
    const b = await seedUser("f210-b@example.test");
    const d1 = a.desktops[0]!;

    const firstList = await listDesktopTemplates(appPrisma, { userId: a.user.id });
    const secondList = await listDesktopTemplates(appPrisma, { userId: a.user.id });
    expect(firstList.templates).toHaveLength(5);
    expect(secondList.templates).toHaveLength(5);
    expect(firstList.templates.every((t) => t.isSystem)).toBe(true);

    // No se puede eliminar una plantilla de sistema → 404 (D-022)
    const cocina = firstList.templates.find((t) => t.slug === "system-cocina")!;
    await expect(
      deleteDesktopTemplate(appPrisma, { userId: a.user.id }, cocina.id),
    ).rejects.toThrow(NotFoundError);

    // Guardar escritorio activo como plantilla propia
    const { template: ownTpl } = await createDesktopTemplate(
      appPrisma,
      { userId: a.user.id },
      { name: "Mi base", description: "Copia de General", sourceDesktopId: d1.id },
    );
    expect(ownTpl.isSystem).toBe(false);
    expect(ownTpl.widgetCount).toBeGreaterThan(0);

    // Aplicar plantilla de sistema "Cocina" a d1 → crea instantánea previa pre_template y sube layoutVersion
    const beforeVersion = d1.layoutVersion;
    const applied = await applyDesktopTemplate(appPrisma, { userId: a.user.id }, cocina.id, {
      desktopId: d1.id,
    });
    expect(applied.layoutVersion).toBe(beforeVersion + 1);
    expect(applied.desktop.background).toEqual({ kind: "preset", preset: "sand", dim: 0.12 });
    expect(applied.widgets).toHaveLength(2);
    expect(applied.preApplySnapshotId).toBeTruthy();

    const snaps = await listDesktopSnapshots(appPrisma, { userId: a.user.id }, d1.id);
    expect(snaps.snapshots[0]?.reason).toBe("pre_template");

    // Crear nuevo escritorio desde plantilla (liberando 1 hueco bajo free=3)
    await prisma.desktop.delete({ where: { id: a.desktops[2]!.id } });
    const createdFromTpl = await createDesktop(
      appPrisma,
      { userId: a.user.id },
      {
        name: "Mi Cocina",
        templateId: cocina.id,
      },
    );
    const newDesktopWidgets = await listDesktopWidgets(
      appPrisma,
      { userId: a.user.id },
      createdFromTpl.id,
    );
    expect(newDesktopWidgets.widgets).toHaveLength(2);
    expect(createdFromTpl.background).toEqual({ kind: "preset", preset: "sand", dim: 0.12 });

    // Aislamiento D-022: usuario B no puede aplicar ni borrar plantilla propia de A
    await expect(
      applyDesktopTemplate(appPrisma, { userId: b.user.id }, ownTpl.id, {
        desktopId: b.desktops[0]!.id,
      }),
    ).rejects.toThrow(NotFoundError);
    await expect(
      deleteDesktopTemplate(appPrisma, { userId: b.user.id }, ownTpl.id),
    ).rejects.toThrow(NotFoundError);

    // Validación estricta (400)
    await expect(
      createDesktopTemplate(appPrisma, { userId: a.user.id }, { name: "Mala", extra: true }),
    ).rejects.toThrow(ValidationError);

    // CR86-1: plantilla con data explícito y fileId de fondo inexistente/ajeno → 404 (D-022)
    await expect(
      createDesktopTemplate(
        appPrisma,
        { userId: a.user.id },
        {
          name: "Con foto inexistente",
          data: {
            version: 1,
            background: { kind: "image", fileId: "01a2ca9c-5d0b-70a1-a25b-0c79c495176a", dim: 0.2 },
            widgets: [],
          },
        },
      ),
    ).rejects.toThrow(NotFoundError);

    // A sí puede eliminar su propia plantilla
    const del = await deleteDesktopTemplate(appPrisma, { userId: a.user.id }, ownTpl.id);
    expect(del.deletedId).toBe(ownTpl.id);
  });
});
