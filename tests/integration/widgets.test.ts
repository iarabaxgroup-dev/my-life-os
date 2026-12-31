import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors";
import {
  createDefaultDesktops,
  duplicateDesktop,
  getStartDesktopWithWidgets,
} from "@/modules/desktops";
import {
  createWidgetInstance,
  deleteWidgetInstance,
  listDesktopWidgets,
  resetWidgetInstance,
  updateDesktopLayout,
  updateWidgetInstance,
} from "@/modules/widgets";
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

async function seedUserWithDesktops(email: string) {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "x",
      displayName: email.split("@")[0]!,
      passwordNormalization: "nfc",
    },
  });
  const space = await prisma.space.create({
    data: { name: "Personal", type: "personal", ownerId: user.id },
  });
  await prisma.spaceMember.create({
    data: { spaceId: space.id, userId: user.id, role: "owner" },
  });
  const desktops = await prisma.$transaction((tx) =>
    createDefaultDesktops(tx, { userId: user.id, spaceId: space.id }),
  );
  return { user, space, desktops };
}

describe("F2-04: WidgetInstance CRUD, layout y compatibilidad con mylifeos_app", () => {
  it("createDefaultDesktops siembra 3 widgets iniciales en General y duplicateDesktop los copia", async () => {
    const { user, desktops } = await seedUserWithDesktops("starter@example.test");
    const general = desktops.find((d) => d.isDefault)!;

    const start = await getStartDesktopWithWidgets(appPrisma, { userId: user.id });
    expect(start).not.toBeNull();
    expect(start!.desktop.id).toBe(general.id);
    expect(start!.widgets.map((w) => w.type)).toEqual(["clock", "quick-notes", "quick-launcher"]);

    await prisma.desktop.delete({ where: { id: desktops[2]!.id } });
    const copy = await duplicateDesktop(appPrisma, { userId: user.id }, general.id);
    const copyList = await listDesktopWidgets(appPrisma, { userId: user.id }, copy.id);
    expect(copyList.widgets).toHaveLength(3);
    expect(copyList.widgets.map((w) => w.type)).toEqual(["clock", "quick-notes", "quick-launcher"]);
  });

  it("ejecuta CRUD completo, reset y actualización de layout bajo rol no propietario mylifeos_app", async () => {
    const { user, desktops } = await seedUserWithDesktops("crud@example.test");
    const org = desktops[1]!; // Organización empieza vacío

    // Crear widget (calcula posición libre sin solapes)
    const created = await createWidgetInstance(appPrisma, { userId: user.id }, org.id, {
      type: "quick-notes",
      size: "M",
      config: { title: "Apuntes del día", placeholder: "Escribe aquí" },
    });
    expect(created.widget.type).toBe("quick-notes");
    expect(created.widget.config).toEqual({
      title: "Apuntes del día",
      placeholder: "Escribe aquí",
    });
    expect(created.layoutVersion).toBe(2);

    // Actualizar visibilidad, apariencia y configuración (no cambia layoutVersion)
    const updatedRes = await updateWidgetInstance(
      appPrisma,
      { userId: user.id },
      created.widget.id,
      {
        hidden: true,
        appearance: { variant: "strong", showHeader: false },
        config: { title: "Notas urgentes", placeholder: "Prioridad" },
      },
    );
    expect(updatedRes.layoutVersion).toBe(2);
    expect(updatedRes.widget.hidden).toBe(true);
    expect(updatedRes.widget.appearance).toEqual({
      variant: "strong",
      accent: null,
      showHeader: false,
    });
    expect(updatedRes.widget.config).toEqual({ title: "Notas urgentes", placeholder: "Prioridad" });

    // Restaurar configuración y apariencia por defecto
    const reset = await resetWidgetInstance(appPrisma, { userId: user.id }, created.widget.id);
    expect(reset.config).toEqual({
      title: "Notas rápidas",
      placeholder: "Escribe una nota rápida…",
    });
    expect(reset.appearance).toEqual({ variant: "default", accent: null, showHeader: true });

    // Actualizar layout con versión correcta → OK (incrementa a 3)
    const moved = await updateDesktopLayout(appPrisma, { userId: user.id }, org.id, {
      layoutVersion: 2,
      widgets: [
        {
          id: created.widget.id,
          layouts: {
            lg: { x: 2, y: 1, w: 6, h: 3 },
            md: { x: 0, y: 1, w: 4, h: 3 },
            sm: { x: 0, y: 0, w: 4, h: 2 },
          },
        },
      ],
    });
    expect(moved.layoutVersion).toBe(3);
    expect(moved.widgets[0]?.layouts.lg).toEqual({ x: 2, y: 1, w: 6, h: 3 });

    // Versión obsoleta → 409 ConflictError
    await expect(
      updateDesktopLayout(appPrisma, { userId: user.id }, org.id, {
        layoutVersion: 2,
        widgets: [{ id: created.widget.id, layouts: moved.widgets[0]!.layouts }],
      }),
    ).rejects.toThrow(ConflictError);

    // Eliminar widget
    const deleted = await deleteWidgetInstance(appPrisma, { userId: user.id }, created.widget.id);
    expect(deleted.deletedId).toBe(created.widget.id);
    expect(deleted.layoutVersion).toBe(4);
  });

  it("aplica aislamiento D-022 (404 para ajeno/UUID inválido) y validación Zod estricta (400)", async () => {
    const a = await seedUserWithDesktops("a@example.test");
    const b = await seedUserWithDesktops("b@example.test");
    const aDesktop = a.desktops[0]!;
    const aList = await listDesktopWidgets(appPrisma, { userId: a.user.id }, aDesktop.id);
    const aWidget = aList.widgets[0]!;

    // Otro usuario → 404 en todas las operaciones
    await expect(listDesktopWidgets(appPrisma, { userId: b.user.id }, aDesktop.id)).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      createWidgetInstance(appPrisma, { userId: b.user.id }, aDesktop.id, { type: "clock" }),
    ).rejects.toThrow(NotFoundError);
    await expect(
      updateWidgetInstance(appPrisma, { userId: b.user.id }, aWidget.id, { hidden: true }),
    ).rejects.toThrow(NotFoundError);
    await expect(resetWidgetInstance(appPrisma, { userId: b.user.id }, aWidget.id)).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      deleteWidgetInstance(appPrisma, { userId: b.user.id }, aWidget.id),
    ).rejects.toThrow(NotFoundError);

    // Non-UUID → 404 (D-022)
    await expect(
      updateWidgetInstance(appPrisma, { userId: a.user.id }, "no-es-uuid", { hidden: true }),
    ).rejects.toThrow(NotFoundError);

    // CR80-1: cambiar tamaño a L/XL con hermanos recoloca sin solapes e incrementa layoutVersion;
    // enviar layouts que solapan con un hermano responde 400 sin modificar BD ni versión.
    const aSecond = aList.widgets[1]!;
    const beforeVersion = aList.layoutVersion;
    await expect(
      updateWidgetInstance(appPrisma, { userId: a.user.id }, aWidget.id, {
        layouts: {
          lg: { x: aSecond.layouts.lg.x, y: aSecond.layouts.lg.y, w: 3, h: 2 },
          md: aWidget.layouts.md,
          sm: aWidget.layouts.sm,
        },
      }),
    ).rejects.toThrow(ValidationError);

    const resized = await updateWidgetInstance(appPrisma, { userId: a.user.id }, aSecond.id, {
      size: "L",
    });
    expect(resized.layoutVersion).toBe(beforeVersion + 1);
    expect(resized.widget.size).toBe("L");
    // Un PATCH /layout posterior con la versión previa ahora dispara 409
    await expect(
      updateDesktopLayout(appPrisma, { userId: a.user.id }, aDesktop.id, {
        layoutVersion: beforeVersion,
        widgets: [{ id: resized.widget.id, layouts: resized.widget.layouts }],
      }),
    ).rejects.toThrow(ConflictError);

    // Tipo desconocido o config inválida → 400
    await expect(
      createWidgetInstance(appPrisma, { userId: a.user.id }, aDesktop.id, { type: "no-existe" }),
    ).rejects.toThrow(ValidationError);
    await expect(
      updateWidgetInstance(appPrisma, { userId: a.user.id }, aWidget.id, {
        config: { format24h: "si", extraKey: 1 },
      }),
    ).rejects.toThrow(ValidationError);
  });
});
