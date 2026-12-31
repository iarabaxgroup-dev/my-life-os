import type { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { newPrisma, seedAccount, type SeededAccount } from "../helpers/e2e-shell-seed";

test.describe.configure({ mode: "serial", retries: 0 });

const PORT = Number(process.env.E2E_APP_PORT || 3100);
const APP = `http://127.0.0.1:${PORT}`;
const tag = Date.now().toString(36);

let db: PrismaClient;
let userA: SeededAccount;
let desktopId: string;
let clockWidgetId: string;
let notesWidgetId: string;

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

async function resizeWidget(page: Page, widgetId: string, dx: number, dy: number) {
  const handle = page.locator(`[data-widget-id="${widgetId}"] .react-resizable-handle`);
  await expect(handle).toBeVisible();
  const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2 + dx, box!.y + box!.height / 2 + dy, { steps: 8 });
  await page.mouse.up();
}

test.beforeAll(async () => {
  db = newPrisma();
  userA = await seedAccount(db, {
    email: `f205-a-${tag}@example.test`,
    spaceName: "Espacio F205",
  });

  const desktop = await db.desktop.create({
    data: {
      spaceId: userA.spaceId!,
      userId: userA.userId,
      name: "General",
      icon: "home",
      position: 0,
      isDefault: true,
    },
  });
  desktopId = desktop.id;

  await db.userPreference.upsert({
    where: { userId: userA.userId },
    create: { userId: userA.userId, startDesktopId: desktop.id },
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
  clockWidgetId = clock.id;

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
  notesWidgetId = notes.id;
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

test.describe("F2-05: autoguardado con debounce, flush al salir y concurrencia layoutVersion", () => {
  test("autoguarda con debounce, hace flush al salir de edición, sincroniza con otro dispositivo y resuelve 409 sin pisar cambios", async ({
    browser,
  }) => {
    // Dispositivo A (primer contexto)
    const contextA = await browser.newContext({ viewport: { width: 1520, height: 920 } });
    const pageA = await contextA.newPage();
    await signIn(pageA, userA);
    await pageA.goto(`${APP}/inicio`);

    const boardA = pageA.locator(`[data-desktop-board="${desktopId}"]`);
    await expect(boardA).toBeVisible();
    await expect(boardA).toHaveAttribute("data-layout-version", "1");

    // Abrir Dispositivo B (segundo contexto de navegador) ANTES de que A edite, con layoutVersion=1
    const contextB = await browser.newContext({ viewport: { width: 1520, height: 920 } });
    const pageB = await contextB.newPage();
    await signIn(pageB, userA);
    await pageB.goto(`${APP}/inicio`);
    const boardB = pageB.locator(`[data-desktop-board="${desktopId}"]`);
    await expect(boardB).toBeVisible();
    await expect(boardB).toHaveAttribute("data-layout-version", "1");

    // Dispositivo A entra en modo edición, redimensiona y sale INMEDIATAMENTE para probar el flush garantizado
    await pageA.locator("[data-toggle-edit-mode]").click();
    const initialClockRect = await boardA
      .locator(`[data-widget-id="${clockWidgetId}"]`)
      .getAttribute("data-widget-rect");

    const flushPatchPromise = pageA.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/desktops/${desktopId}/layout`) &&
        res.request().method() === "PATCH",
    );
    await resizeWidget(pageA, clockWidgetId, 140, 90);
    await expect(boardA).toHaveAttribute("data-autosave-state", /pending|saving/);
    await pageA.locator("[data-toggle-edit-mode]").click();

    const flushRes = await flushPatchPromise;
    expect(flushRes.status()).toBe(200);
    await expect(boardA).toHaveAttribute("data-autosave-state", "saved");
    await expect(boardA).toHaveAttribute("data-layout-version", "2");

    const savedClockRect = await boardA
      .locator(`[data-widget-id="${clockWidgetId}"]`)
      .getAttribute("data-widget-rect");
    expect(savedClockRect).not.toBe(initialClockRect);

    // Recargar Dispositivo A y comprobar que persiste idéntico
    await pageA.reload();
    await expect(boardA.locator(`[data-widget-id="${clockWidgetId}"]`)).toHaveAttribute(
      "data-widget-rect",
      savedClockRect!,
    );

    // Abrir un tercer contexto limpio («otro dispositivo nuevo») y comprobar que ve exactamente el mismo diseño
    const contextC = await browser.newContext({ viewport: { width: 1520, height: 920 } });
    const pageC = await contextC.newPage();
    await signIn(pageC, userA);
    await pageC.goto(`${APP}/inicio`);
    const boardC = pageC.locator(`[data-desktop-board="${desktopId}"]`);
    await expect(boardC).toHaveAttribute("data-layout-version", "2");
    await expect(boardC.locator(`[data-widget-id="${clockWidgetId}"]`)).toHaveAttribute(
      "data-widget-rect",
      savedClockRect!,
    );
    await contextC.close();

    // Dispositivo B (que sigue con layoutVersion=1) intenta editar → debe recibir 409 y NO pisar los cambios de A
    await pageB.locator("[data-toggle-edit-mode]").click();
    const conflictPromise = pageB.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/desktops/${desktopId}/layout`) &&
        res.request().method() === "PATCH",
    );
    await resizeWidget(pageB, notesWidgetId, 110, 80);
    const conflictRes = await conflictPromise;
    expect(conflictRes.status()).toBe(409);

    await expect(boardB).toHaveAttribute("data-autosave-state", "conflict");
    await expect(boardB.locator("[data-board-error]")).toHaveAttribute("data-conflict", "true");
    const reloadBtn = boardB.locator("[data-reload-layout]");
    await expect(reloadBtn).toBeVisible();

    // Pulsar «Recargar diseño» en Dispositivo B sincroniza con el servidor (versión 2 y rectángulo de A)
    await reloadBtn.click();
    await expect(boardB).toHaveAttribute("data-layout-version", "2");
    await expect(boardB).toHaveAttribute("data-autosave-state", "idle");
    await expect(boardB.locator(`[data-widget-id="${clockWidgetId}"]`)).toHaveAttribute(
      "data-widget-rect",
      savedClockRect!,
    );

    await contextA.close();
    await contextB.close();
  });

  test("CR80-1: PATCH /api/v1/widgets/:id rechaza solapes (400) y al cambiar size incrementa layoutVersion", async ({
    request,
  }) => {
    const authHeaders = {
      cookie: `mlos_session=${userA.token}`,
      origin: APP,
      "x-requested-with": "myos",
      "content-type": "application/json",
    };

    const listBefore = await request.get(`${APP}/api/v1/desktops/${desktopId}/widgets`, {
      headers: { cookie: `mlos_session=${userA.token}` },
    });
    expect(listBefore.status()).toBe(200);
    const beforeData = (await listBefore.json()) as {
      layoutVersion: number;
      widgets: Array<{
        id: string;
        layouts: {
          lg: { x: number; y: number; w: number; h: number };
          md: { x: number; y: number; w: number; h: number };
          sm: { x: number; y: number; w: number; h: number };
        };
      }>;
    };
    const notesBefore = beforeData.widgets.find((w) => w.id === notesWidgetId)!;
    const clockBefore = beforeData.widgets.find((w) => w.id === clockWidgetId)!;

    // Enviar layouts solapados con notes → 400
    const overlapRes = await request.patch(`${APP}/api/v1/widgets/${clockWidgetId}`, {
      headers: authHeaders,
      data: {
        layouts: {
          lg: { x: notesBefore.layouts.lg.x, y: notesBefore.layouts.lg.y, w: 3, h: 2 },
          md: clockBefore.layouts.md,
          sm: clockBefore.layouts.sm,
        },
      },
    });
    expect(overlapRes.status()).toBe(400);

    // Cambiar size a L → 200 y sube layoutVersion sin solapes
    const sizeRes = await request.patch(`${APP}/api/v1/widgets/${notesWidgetId}`, {
      headers: authHeaders,
      data: { size: "L" },
    });
    expect(sizeRes.status()).toBe(200);
    const sizeData = (await sizeRes.json()) as { layoutVersion: number; widget: { size: string } };
    expect(sizeData.widget.size).toBe("L");
    expect(sizeData.layoutVersion).toBe(beforeData.layoutVersion + 1);
  });
});
