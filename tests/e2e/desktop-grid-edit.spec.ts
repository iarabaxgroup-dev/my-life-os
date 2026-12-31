import type { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { newPrisma, seedAccount, type SeededAccount } from "../helpers/e2e-shell-seed";

test.describe.configure({ mode: "serial", retries: 0 });

const PORT = Number(process.env.E2E_APP_PORT || 3100);
const APP = `http://127.0.0.1:${PORT}`;
const tag = Date.now().toString(36);

let db: PrismaClient;
let userA: SeededAccount;
let userB: SeededAccount;
let desktopAId: string;
let clockWidgetId: string;
let notesWidgetId: string;
let launcherWidgetId: string;

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

async function seedDesktopWithStarterWidgets(acc: SeededAccount) {
  const desktop = await db.desktop.create({
    data: {
      spaceId: acc.spaceId!,
      userId: acc.userId,
      name: "General",
      icon: "home",
      position: 0,
      isDefault: true,
    },
  });
  await db.userPreference.upsert({
    where: { userId: acc.userId },
    create: { userId: acc.userId, startDesktopId: desktop.id },
    update: { startDesktopId: desktop.id },
  });

  const clock = await db.widgetInstance.create({
    data: {
      desktopId: desktop.id,
      type: "clock",
      size: "S",
      layouts: {
        lg: { x: 0, y: 0, w: 3, h: 2 },
        md: { x: 0, y: 0, w: 4, h: 2 },
        sm: { x: 0, y: 0, w: 4, h: 2 },
      },
      config: { format24h: true, showSeconds: false, showDate: true },
      appearance: { variant: "default", accent: null, showHeader: true },
      hidden: false,
    },
  });

  const notes = await db.widgetInstance.create({
    data: {
      desktopId: desktop.id,
      type: "quick-notes",
      size: "M",
      layouts: {
        lg: { x: 3, y: 0, w: 5, h: 3 },
        md: { x: 4, y: 0, w: 4, h: 3 },
        sm: { x: 0, y: 2, w: 4, h: 2 },
      },
      config: { title: "Notas rápidas", placeholder: "Escribe una nota rápida…" },
      appearance: { variant: "default", accent: null, showHeader: true },
      hidden: false,
    },
  });

  const launcher = await db.widgetInstance.create({
    data: {
      desktopId: desktop.id,
      type: "quick-launcher",
      size: "M",
      layouts: {
        lg: { x: 8, y: 0, w: 4, h: 3 },
        md: { x: 0, y: 2, w: 4, h: 3 },
        sm: { x: 0, y: 4, w: 4, h: 2 },
      },
      config: {
        columns: 2,
        items: [{ label: "Configuración", href: "/configuracion" }],
      },
      appearance: { variant: "default", accent: null, showHeader: true },
      hidden: false,
    },
  });

  return { desktop, clock, notes, launcher };
}

test.beforeAll(async () => {
  db = newPrisma();
  userA = await seedAccount(db, {
    email: `f204-a-${tag}@example.test`,
    spaceName: "Espacio F204 A",
  });
  userB = await seedAccount(db, {
    email: `f204-b-${tag}@example.test`,
    spaceName: "Espacio F204 B",
  });
  const seeded = await seedDesktopWithStarterWidgets(userA);
  desktopAId = seeded.desktop.id;
  clockWidgetId = seeded.clock.id;
  notesWidgetId = seeded.notes.id;
  launcherWidgetId = seeded.launcher.id;
});

test.afterAll(async () => {
  if (db) {
    const userIds = [userA?.userId, userB?.userId].filter(Boolean);
    if (userIds.length > 0) {
      await db.auditLog.deleteMany({ where: { userId: { in: userIds } } });
      await db.space.deleteMany({ where: { ownerId: { in: userIds } } });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await db.$disconnect();
  }
});

test.describe("F2-04: cuadrícula en /inicio y modo edición en 3 breakpoints", () => {
  test("escritorio lg (12 cols): lectura bloqueada, edición mueve/redimensiona/configura/oculta/restaura/elimina y persiste", async ({
    page,
  }) => {
    // 1480 px de viewport → descontando la sidebar, el contenedor supera 1200 px (lg, 12 cols)
    await page.setViewportSize({ width: 1520, height: 920 });
    await signIn(page, userA);
    await page.goto("/inicio");

    const board = page.locator(`[data-desktop-board="${desktopAId}"]`);
    await expect(board).toBeVisible();
    await expect(board).toHaveAttribute("data-breakpoint", "lg");
    await expect(board).toHaveAttribute("data-cols", "12");
    await expect(board).toHaveAttribute("data-edit-mode", "false");
    await expect(board).toHaveAttribute("data-overlaps", "false");

    const clockEl = board.locator(`[data-widget-id="${clockWidgetId}"]`);
    const notesEl = board.locator(`[data-widget-id="${notesWidgetId}"]`);
    const launcherEl = board.locator(`[data-widget-id="${launcherWidgetId}"]`);
    await expect(clockEl).toBeVisible();
    await expect(notesEl).toBeVisible();
    await expect(launcherEl).toBeVisible();

    // Fuera de modo edición: sin asa de redimensionado y el arrastre no mueve el widget
    await expect(clockEl.locator(".react-resizable-handle")).toBeHidden();
    const initialClockRect = await clockEl.getAttribute("data-widget-rect");
    const clockBoxRead = await clockEl.boundingBox();
    expect(clockBoxRead).not.toBeNull();
    await page.mouse.move(clockBoxRead!.x + 40, clockBoxRead!.y + 18);
    await page.mouse.down();
    await page.mouse.move(clockBoxRead!.x + 280, clockBoxRead!.y + 200, { steps: 6 });
    await page.mouse.up();
    await expect(clockEl).toHaveAttribute("data-widget-rect", initialClockRect!);

    // Activar modo edición
    await page.locator("[data-toggle-edit-mode]").click();
    await expect(board).toHaveAttribute("data-edit-mode", "true");
    await expect(clockEl.locator(".react-resizable-handle")).toBeVisible();

    // Redimensionar clock dentro de sus límites y verificar persistencia vía API
    const resizeHandle = clockEl.locator(".react-resizable-handle");
    const handleBox = await resizeHandle.boundingBox();
    expect(handleBox).not.toBeNull();
    const layoutPatchPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/desktops/${desktopAId}/layout`) &&
        res.request().method() === "PATCH",
    );
    await page.mouse.move(
      handleBox!.x + handleBox!.width / 2,
      handleBox!.y + handleBox!.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(handleBox!.x + 140, handleBox!.y + 90, { steps: 8 });
    await page.mouse.up();
    const layoutRes = await layoutPatchPromise;
    expect(layoutRes.status()).toBe(200);
    await expect(board).toHaveAttribute("data-overlaps", "false");
    const resizedClockRect = await clockEl.getAttribute("data-widget-rect");
    expect(resizedClockRect).not.toBe(initialClockRect);

    // Cambiar apariencia de Notas rápidas (default → subtle)
    await notesEl.getByRole("button", { name: "Cambiar apariencia de Notas rápidas" }).click();
    await expect(notesEl.locator(`[data-widget-frame="${notesWidgetId}"]`)).toHaveAttribute(
      "data-widget-variant",
      "subtle",
    );

    // Configurar Notas rápidas (cambiar título)
    await notesEl.getByRole("button", { name: "Configurar Notas rápidas" }).click();
    const dialog = page.locator("[data-widget-config-dialog]");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Título").fill("Ideas clave");
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(notesEl.getByRole("heading", { level: 2, name: "Ideas clave" })).toBeVisible();

    // Restaurar Notas rápidas (vuelve a "Notas rápidas" y variant "default")
    await notesEl.getByRole("button", { name: "Restaurar configuración de Ideas clave" }).click();
    await expect(notesEl.getByRole("heading", { level: 2, name: "Notas rápidas" })).toBeVisible();
    await expect(notesEl.locator(`[data-widget-frame="${notesWidgetId}"]`)).toHaveAttribute(
      "data-widget-variant",
      "default",
    );

    // Ocultar Notas rápidas: visible con marca "Oculto" en edición, desaparece al salir de edición
    await notesEl.getByRole("button", { name: "Ocultar Notas rápidas" }).click();
    await expect(notesEl.locator(`[data-widget-frame="${notesWidgetId}"]`)).toHaveAttribute(
      "data-widget-hidden",
      "true",
    );
    await page.locator("[data-toggle-edit-mode]").click();
    await expect(board).toHaveAttribute("data-edit-mode", "false");
    await expect(board.locator(`[data-widget-id="${notesWidgetId}"]`)).toHaveCount(0);

    // Volver a edición, mostrar Notas rápidas y eliminar Accesos rápidos
    await page.locator("[data-toggle-edit-mode]").click();
    await expect(notesEl).toBeVisible();
    await notesEl.getByRole("button", { name: "Mostrar Notas rápidas" }).click();
    await expect(notesEl.locator(`[data-widget-frame="${notesWidgetId}"]`)).toHaveAttribute(
      "data-widget-hidden",
      "false",
    );

    await launcherEl.getByRole("button", { name: "Eliminar Accesos rápidos" }).click();
    await expect(board.locator(`[data-widget-id="${launcherWidgetId}"]`)).toHaveCount(0);

    // Salir de edición y recargar para verificar persistencia real en BD
    await page.locator("[data-toggle-edit-mode]").click();
    await page.reload();
    await expect(board.locator(`[data-widget-id="${clockWidgetId}"]`)).toHaveAttribute(
      "data-widget-rect",
      resizedClockRect!,
    );
    await expect(board.locator(`[data-widget-id="${notesWidgetId}"]`)).toBeVisible();
    await expect(board.locator(`[data-widget-id="${launcherWidgetId}"]`)).toHaveCount(0);
  });

  test("tablet md (8 cols) y móvil sm (4 cols): breakpoints por ancho de contenedor, sin solapes ni scroll horizontal", async ({
    page,
  }) => {
    await signIn(page, userA);

    // Tablet: viewport 1100 px → contenedor ~830 px → md (8 columnas)
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.goto("/inicio");
    const board = page.locator(`[data-desktop-board="${desktopAId}"]`);
    await expect(board).toHaveAttribute("data-breakpoint", "md");
    await expect(board).toHaveAttribute("data-cols", "8");
    await expect(board).toHaveAttribute("data-overlaps", "false");

    await page.locator("[data-toggle-edit-mode]").click();
    await expect(board).toHaveAttribute("data-edit-mode", "true");
    await page.locator("[data-toggle-edit-mode]").click();
    await expect(board).toHaveAttribute("data-edit-mode", "false");

    // Móvil: viewport 390×844 → contenedor < 768 px → sm (4 columnas), sin desbordamiento horizontal
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(board).toHaveAttribute("data-breakpoint", "sm");
    await expect(board).toHaveAttribute("data-cols", "4");
    await expect(board).toHaveAttribute("data-overlaps", "false");
    const overflow = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      vw: document.documentElement.clientWidth,
    }));
    expect(overflow.sw).toBeLessThanOrEqual(overflow.vw);
  });

  test("seguridad API: D-036 (403 sin X-Requested-With) y D-022 (404 desde otro usuario)", async ({
    request,
  }) => {
    // Sin X-Requested-With → 403
    const csrfRes = await request.patch(`${APP}/api/v1/widgets/${clockWidgetId}`, {
      headers: {
        cookie: `mlos_session=${userA.token}`,
        origin: APP,
        "content-type": "application/json",
      },
      data: { hidden: true },
    });
    expect(csrfRes.status()).toBe(403);

    // Usuario B intenta tocar widget y layout de usuario A → 404 (D-022)
    const foreignWidgetRes = await request.patch(`${APP}/api/v1/widgets/${clockWidgetId}`, {
      headers: {
        cookie: `mlos_session=${userB.token}`,
        origin: APP,
        "x-requested-with": "myos",
        "content-type": "application/json",
      },
      data: { hidden: true },
    });
    expect(foreignWidgetRes.status()).toBe(404);

    const foreignLayoutRes = await request.patch(`${APP}/api/v1/desktops/${desktopAId}/layout`, {
      headers: {
        cookie: `mlos_session=${userB.token}`,
        origin: APP,
        "x-requested-with": "myos",
        "content-type": "application/json",
      },
      data: { widgets: [] },
    });
    expect(foreignLayoutRes.status()).toBe(404);
  });
});
