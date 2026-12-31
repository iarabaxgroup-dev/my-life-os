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
    email: `f209-a-${tag}@example.test`,
    spaceName: "Espacio F209 A",
  });
  userB = await seedAccount(db, {
    email: `f209-b-${tag}@example.test`,
    spaceName: "Espacio F209 B",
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
        await db.auditLog.deleteMany({ where: { userId: acc.userId } });
        await db.space.deleteMany({ where: { ownerId: acc.userId } });
        await db.user.deleteMany({ where: { id: acc.userId } });
      }
    }
    await db.$disconnect();
  }
});

test.describe("F2-09: instantáneas e historial en /inicio", () => {
  test("crea instantánea manual, añade un widget, restaura exactamente el estado anterior, persiste tras recarga y cumple axe AA", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, userA);
    await page.goto("/inicio");

    const board = page.locator(`[data-desktop-board="${desktopAId}"]`);
    await expect(board).toBeVisible();
    await expect(page.locator("[data-widget-type='clock']")).toHaveCount(1);
    await expect(page.locator("[data-widget-type='quick-notes']")).toHaveCount(0);

    await page.locator("[data-open-snapshots]").click();
    const dialog = page.locator("[data-snapshots-dialog]");
    await expect(dialog).toBeVisible();

    const axeOpen = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axeOpen.violations).toEqual([]);

    await page.locator("[data-snapshot-label-input]").fill("Punto seguro inicial");
    await page.locator("[data-snapshot-create]").click();
    const snapItem = page.locator("[data-snapshot-item]").first();
    await expect(snapItem).toContainText("Punto seguro inicial");
    const snapId = await snapItem.getAttribute("data-snapshot-item");
    expect(snapId).toBeTruthy();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.locator("[data-open-widget-catalog]").click();
    await page.locator("[data-widget-catalog-item='quick-notes']").click();
    await page.locator("[data-widget-catalog-submit]").click();
    await expect(page.locator("[data-widget-type='quick-notes']")).toHaveCount(1);
    await expect(board).toHaveAttribute("data-layout-version", "2");

    await page.locator("[data-open-snapshots]").click();
    await expect(dialog).toBeVisible();
    await page.locator(`[data-snapshot-restore="${snapId!}"]`).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("[data-catalog-feedback]")).toContainText("restaurado");

    await expect(page.locator("[data-widget-type='clock']")).toHaveCount(1);
    await expect(page.locator("[data-widget-type='quick-notes']")).toHaveCount(0);
    await expect(board).toHaveAttribute("data-layout-version", "3");

    await page.reload();
    await expect(page.locator("[data-widget-type='clock']")).toHaveCount(1);
    await expect(page.locator("[data-widget-type='quick-notes']")).toHaveCount(0);
    await expect(board).toHaveAttribute("data-layout-version", "3");

    await page.locator("[data-open-snapshots]").click();
    await expect(page.locator("[data-snapshot-reason='pre_restore']")).toHaveCount(1);

    const axeFinal = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axeFinal.violations).toEqual([]);
  });

  test("seguridad API: D-036 (403 sin X-Requested-With), D-022 (404 escritorio ajeno) y validación estricta (400)", async ({
    page,
  }) => {
    await signIn(page, userA);

    const noHeader = await page.request.post(`${APP}/api/v1/desktops/${desktopAId}/snapshots`, {
      headers: { "Content-Type": "application/json", Origin: APP },
      data: { reason: "manual" },
    });
    expect(noHeader.status()).toBe(403);

    const badBody = await page.request.post(`${APP}/api/v1/desktops/${desktopAId}/snapshots`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
      data: { extraField: true },
    });
    expect(badBody.status()).toBe(400);

    const foreignGet = await page.request.get(`${APP}/api/v1/desktops/${desktopBId}/snapshots`);
    expect(foreignGet.status()).toBe(404);
  });
});
