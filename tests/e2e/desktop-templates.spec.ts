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
let userB: SeededAccount;
let desktopAId: string;
let desktopBId: string;

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.beforeAll(async () => {
  db = newPrisma();
  userA = await seedAccount(db, {
    email: `f210-a-${tag}@example.test`,
    spaceName: "Espacio F210 A",
  });
  userB = await seedAccount(db, {
    email: `f210-b-${tag}@example.test`,
    spaceName: "Espacio F210 B",
  });

  const dA = await db.desktop.create({
    data: {
      spaceId: userA.spaceId!,
      userId: userA.userId,
      name: "General",
      icon: "layout-grid",
      position: 0,
      isDefault: true,
    },
  });
  const dB = await db.desktop.create({
    data: {
      spaceId: userB.spaceId!,
      userId: userB.userId,
      name: "Ajeno",
      icon: "layout-grid",
      position: 0,
      isDefault: true,
    },
  });
  desktopAId = dA.id;
  desktopBId = dB.id;

  await db.userPreference.upsert({
    where: { userId: userA.userId },
    create: { userId: userA.userId, startDesktopId: dA.id },
    update: { startDesktopId: dA.id },
  });

  await db.widgetInstance.create({
    data: {
      desktopId: dA.id,
      type: "clock",
      size: "S",
      layouts: {
        lg: { x: 0, y: 0, w: 3, h: 2 },
        md: { x: 0, y: 0, w: 4, h: 2 },
        sm: { x: 0, y: 0, w: 2, h: 2 },
      },
      config: { format24h: true, showSeconds: false, showDate: true },
      appearance: { variant: "default", accent: null, showHeader: true },
      hidden: false,
    },
  });
});

test.afterAll(async () => {
  if (db) {
    for (const acc of [userA, userB]) {
      if (acc?.userId) {
        await db.desktopTemplate.deleteMany({ where: { ownerId: acc.userId } });
        await db.auditLog.deleteMany({ where: { userId: acc.userId } });
        await db.space.deleteMany({ where: { ownerId: acc.userId } });
        await db.user.deleteMany({ where: { id: acc.userId } });
      }
    }
    await db.$disconnect();
  }
});

test.describe("F2-10: plantillas de sistema, guardar como, aplicar y desde cero", () => {
  test("guarda escritorio como plantilla, aplica plantilla de sistema creando instantánea previa, crea escritorio desde cero y cumple axe AA", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, userA);
    await page.goto("/inicio");

    const board = page.locator(`[data-desktop-board="${desktopAId}"]`);
    await expect(board).toBeVisible();

    // Abrir Plantillas y verificar las 5 de sistema + axe WCAG AA
    await page.locator("[data-open-templates]").click();
    const dialog = page.locator("[data-templates-dialog]");
    await expect(dialog).toBeVisible();
    await expect(page.locator("[data-template-system='true']")).toHaveCount(5);

    const axeOpen = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axeOpen.violations).toEqual([]);

    // Guardar el escritorio actual como plantilla propia
    await page.locator("[data-template-save-name]").fill("Mi plantilla base");
    await page.locator("[data-template-save-desc]").fill("Solo reloj");
    await page.locator("[data-template-save-submit]").click();
    await expect(page.locator("[data-template-system='false']")).toHaveCount(1);
    await expect(page.locator("[data-templates-list]")).toContainText("Mi plantilla base");

    // Aplicar plantilla de sistema "Cocina" → 2 widgets (clock + quick-notes), layoutVersion=2 e instantánea pre_template
    const cocinaRow = page.locator("[data-template-slug='system-cocina']");
    await cocinaRow.locator("[data-template-apply]").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("[data-catalog-feedback]")).toContainText("Cocina");
    await expect(board).toHaveAttribute("data-layout-version", "2");
    await expect(page.locator("[data-widget-type='quick-notes']")).toHaveCount(1);

    // Verificar que se creó la instantánea previa en Historial
    await page.locator("[data-open-snapshots]").click();
    await expect(page.locator("[data-snapshot-reason='pre_template']")).toHaveCount(1);
    await page.keyboard.press("Escape");

    // Crear un escritorio nuevo "Desde cero"
    await page.locator("[data-open-templates]").click();
    await page.locator("[data-new-desktop-name]").fill("En blanco");
    await page.locator("[data-new-desktop-source]").selectOption("scratch");
    await page.locator("[data-new-desktop-create]").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("[data-desktop-indicator]")).toContainText("2 / 2 · En blanco");
    await expect(page.locator("[data-widget-type]")).toHaveCount(0);

    const axeAfter = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axeAfter.violations).toEqual([]);
  });

  test("seguridad API: D-036 (403 sin X-Requested-With), 400 claves extra y D-022 (404 escritorio ajeno o plantilla sistema)", async ({
    page,
  }) => {
    await signIn(page, userA);

    const noHeader = await page.request.post(`${APP}/api/v1/templates`, {
      headers: { "Content-Type": "application/json", Origin: APP },
      data: { name: "Sin header" },
    });
    expect(noHeader.status()).toBe(403);

    const badBody = await page.request.post(`${APP}/api/v1/templates`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
      data: { name: "Mala", extra: true },
    });
    expect(badBody.status()).toBe(400);

    const listRes = await page.request.get(`${APP}/api/v1/templates`);
    expect(listRes.status()).toBe(200);
    const { templates } = (await listRes.json()) as {
      templates: Array<{ id: string; isSystem: boolean }>;
    };
    const sysId = templates.find((t) => t.isSystem)!.id;

    // Eliminar plantilla de sistema → 404
    const delSys = await page.request.delete(`${APP}/api/v1/templates/${sysId}`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
    });
    expect(delSys.status()).toBe(404);

    // Aplicar plantilla a escritorio ajeno → 404
    const applyForeign = await page.request.post(`${APP}/api/v1/templates/${sysId}/apply`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
      data: { desktopId: desktopBId },
    });
    expect(applyForeign.status()).toBe(404);
  });
});
