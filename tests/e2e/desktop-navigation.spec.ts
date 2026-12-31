import AxeBuilder from "@axe-core/playwright";
import type { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { newPrisma, seedAccount, type SeededAccount } from "../helpers/e2e-shell-seed";

test.describe.configure({ mode: "serial", retries: 0 });

const PORT = Number(process.env.E2E_APP_PORT || 3100);
const APP = `http://127.0.0.1:${PORT}`;
const tag = Date.now().toString(36);

let db: PrismaClient;
let userA: SeededAccount;
let desktop1Id: string;
let desktop2Id: string;
let desktop3Id: string;
let notesWidgetId: string;

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.beforeAll(async () => {
  db = newPrisma();
  userA = await seedAccount(db, {
    email: `f207-a-${tag}@example.test`,
    spaceName: "Espacio F207",
  });

  const d1 = await db.desktop.create({
    data: {
      spaceId: userA.spaceId!,
      userId: userA.userId,
      name: "General",
      icon: "layout-grid",
      position: 0,
      isDefault: true,
    },
  });
  const d2 = await db.desktop.create({
    data: {
      spaceId: userA.spaceId!,
      userId: userA.userId,
      name: "Organización",
      icon: "calendar",
      position: 1,
      isDefault: false,
    },
  });
  const d3 = await db.desktop.create({
    data: {
      spaceId: userA.spaceId!,
      userId: userA.userId,
      name: "Personal",
      icon: "user",
      position: 2,
      isDefault: false,
    },
  });
  desktop1Id = d1.id;
  desktop2Id = d2.id;
  desktop3Id = d3.id;

  await db.userPreference.upsert({
    where: { userId: userA.userId },
    create: { userId: userA.userId, startDesktopId: d1.id },
    update: { startDesktopId: d1.id },
  });

  const notes = await db.widgetInstance.create({
    data: {
      desktopId: d1.id,
      type: "quick-notes",
      size: "M",
      layouts: {
        lg: { x: 0, y: 0, w: 5, h: 3 },
        md: { x: 0, y: 0, w: 4, h: 3 },
        sm: { x: 0, y: 0, w: 4, h: 2 },
      },
      config: { title: "Notas rápidas", placeholder: "Escribe una nota rápida…" },
      appearance: { variant: "default", accent: null, showHeader: true },
      hidden: false,
    },
  });
  notesWidgetId = notes.id;

  await db.widgetInstance.create({
    data: {
      desktopId: d2.id,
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
});

test.afterAll(async () => {
  if (db) {
    if (userA?.userId) {
      await db.auditLog.deleteMany({ where: { userId: userA.userId } });
      await db.space.deleteMany({ where: { ownerId: userA.userId } });
      await db.user.deleteMany({ where: { id: userA.userId } });
    }
    await db.$disconnect();
  }
});

test.describe("F2-07: navegación entre escritorios en escritorio y móvil", () => {
  test("escritorio (1440×900): barra, indicador activo, atajos Alt+N/flechas, protección en textarea y flush al cambiar", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, userA);
    await page.goto("/inicio");

    const workspace = page.locator("[data-desktop-workspace]");
    await expect(workspace).toBeVisible();
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop1Id);
    await expect(page.locator("[data-desktop-indicator]")).toContainText("1 / 3 · General");
    await expect(page.locator(`[data-desktop-tab="${desktop1Id}"]`)).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // D-037: sidebar persistente visible en ≥768 px
    await expect(page.locator("nav.shell-nav")).toBeVisible();

    // Atajos NO deben dispararse al escribir en un textarea
    const textarea = page.locator(`[data-widget-id="${notesWidgetId}"] textarea`);
    await textarea.click();
    await textarea.fill("Borrador de prueba");
    await page.keyboard.press("Alt+2");
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop1Id);

    // Quitar foco del campo y usar atajos Alt+2 y Alt+ArrowRight / Alt+ArrowLeft
    await page.locator("h1").click();
    await page.keyboard.press("Alt+2");
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop2Id);
    await expect(page.locator("[data-desktop-indicator]")).toContainText("2 / 3 · Organización");

    await page.keyboard.press("Alt+ArrowRight");
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop3Id);
    await expect(page.locator("[data-desktop-indicator]")).toContainText("3 / 3 · Personal");

    await page.keyboard.press("Alt+1");
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop1Id);

    // Flush del autoguardado pendiente ANTES de cambiar de escritorio
    await page.locator("[data-toggle-edit-mode]").click();
    const handle = page.locator(`[data-widget-id="${notesWidgetId}"] .react-resizable-handle`);
    const box = await handle.boundingBox();
    expect(box).not.toBeNull();

    const flushPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/desktops/${desktop1Id}/layout`) &&
        res.request().method() === "PATCH",
    );
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width / 2 + 120, box!.y + box!.height / 2 + 80, {
      steps: 8,
    });
    await page.mouse.up();

    // Cambiar de escritorio inmediatamente haciendo clic en la pestaña 2 (dentro de la ventana de debounce)
    await page.locator(`[data-desktop-tab="${desktop2Id}"]`).click();
    const flushRes = await flushPromise;
    expect(flushRes.status()).toBe(200);
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop2Id);

    // Volver al escritorio 1 y recargar: el cambio redimensionado se guardó en BD
    await page.locator(`[data-desktop-tab="${desktop1Id}"]`).click();
    await expect(page.locator(`[data-desktop-board="${desktop1Id}"]`)).toHaveAttribute(
      "data-layout-version",
      "2",
    );

    const axeRes = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axeRes.violations).toEqual([]);
  });

  test("móvil (390×844): swipe horizontal cambia de escritorio en lectura, bloqueado en edición, sin scroll horizontal", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, userA);
    await page.goto("/inicio");

    const workspace = page.locator("[data-desktop-workspace]");
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop1Id);

    // D-037: sin desbordamiento horizontal y navegación inferior fija presente
    const overflow = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      vw: document.documentElement.clientWidth,
    }));
    expect(overflow.sw).toBeLessThanOrEqual(overflow.vw);
    await expect(page.locator("nav.shell-nav")).toBeVisible();

    // Simular swipe horizontal hacia la izquierda (siguiente escritorio) en modo lectura
    await workspace.evaluate((el) => {
      const start = new Touch({ identifier: 1, target: el, clientX: 300, clientY: 300 });
      const end = new Touch({ identifier: 1, target: el, clientX: 120, clientY: 305 });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [start] }));
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [end] }));
    });
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop2Id);
    await expect(page.locator("[data-desktop-indicator]")).toContainText("2 / 3 · Organización");

    // En modo edición el swipe NO debe cambiar de escritorio
    await page.locator("[data-toggle-edit-mode]").click();
    await expect(workspace).toHaveAttribute("data-edit-mode", "true");
    await workspace.evaluate((el) => {
      const start = new Touch({ identifier: 2, target: el, clientX: 300, clientY: 300 });
      const end = new Touch({ identifier: 2, target: el, clientX: 120, clientY: 305 });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [start] }));
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [end] }));
    });
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop2Id);

    // Salir de edición y hacer swipe a la derecha → vuelve al escritorio 1
    await page.locator("[data-toggle-edit-mode]").click();
    await expect(workspace).toHaveAttribute("data-edit-mode", "false");
    await workspace.evaluate((el) => {
      const start = new Touch({ identifier: 3, target: el, clientX: 100, clientY: 300 });
      const end = new Touch({ identifier: 3, target: el, clientX: 280, clientY: 305 });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [start] }));
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [end] }));
    });
    await expect(workspace).toHaveAttribute("data-active-desktop-id", desktop1Id);
  });
});
