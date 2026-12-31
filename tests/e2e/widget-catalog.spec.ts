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
let desktop1Id: string;
let desktop2Id: string;
let desktopBId: string;

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.beforeAll(async () => {
  db = newPrisma();
  userA = await seedAccount(db, {
    email: `f208-a-${tag}@example.test`,
    spaceName: "Espacio F208 A",
  });
  userB = await seedAccount(db, {
    email: `f208-b-${tag}@example.test`,
    spaceName: "Espacio F208 B",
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
  desktop1Id = d1.id;
  desktop2Id = d2.id;
  desktopBId = dB.id;

  await db.userPreference.upsert({
    where: { userId: userA.userId },
    create: { userId: userA.userId, startDesktopId: d1.id },
    update: { startDesktopId: d1.id },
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

test.describe("F2-08: catálogo Añadir widget con búsqueda, vista previa y alta en cualquier escritorio", () => {
  test("busca, previsualiza, añade al escritorio activo y a otro escritorio, persiste tras recarga y cumple axe AA", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, userA);
    await page.goto("/inicio");

    // Abrir catálogo
    await page.locator("[data-open-widget-catalog]").click();
    const dialog = page.locator("[data-widget-catalog-dialog]");
    await expect(dialog).toBeVisible();

    // Axe WCAG AA con el catálogo abierto
    const axeOpen = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axeOpen.violations).toEqual([]);

    // Búsqueda sin tildes: "rapidas" → Notas rápidas
    const search = page.locator("[data-widget-catalog-search]");
    await search.fill("rapidas");
    await expect(page.locator("[data-widget-catalog-item='quick-notes']")).toBeVisible();
    await expect(page.locator("[data-widget-catalog-item='clock']")).toHaveCount(0);

    // Búsqueda "reloj" → Reloj y fecha, verificar vista previa y tamaños permitidos (S, M)
    await search.fill("reloj");
    await expect(page.locator("[data-widget-catalog-item='clock']")).toBeVisible();
    await expect(page.locator("[data-widget-catalog-preview]")).toContainText("Reloj y fecha");
    await expect(page.locator("[data-widget-catalog-size='M']")).toBeVisible();
    await expect(page.locator("[data-widget-catalog-size='XL']")).toHaveCount(0);

    // Añadir "clock" tamaño M al escritorio activo (General)
    await page.locator("[data-widget-catalog-size='M']").click();
    await page.locator("[data-widget-catalog-submit]").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("[data-catalog-feedback]")).toContainText("Reloj y fecha");
    await expect(page.locator(`[data-desktop-board="${desktop1Id}"]`)).toHaveAttribute(
      "data-layout-version",
      "2",
    );
    await expect(page.locator("[data-widget-type='clock']")).toHaveCount(1);

    // Volver a abrir y añadir "quick-launcher" tamaño L a OTRO escritorio (Organización)
    await page.locator("[data-open-widget-catalog]").click();
    await page.locator("[data-widget-catalog-item='quick-launcher']").click();
    await page.locator("[data-widget-catalog-size='L']").click();
    await page.locator("[data-widget-catalog-target-desktop]").selectOption(desktop2Id);
    await page.locator("[data-widget-catalog-submit]").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("[data-catalog-feedback]")).toContainText("Organización");

    // Cambiar al escritorio Organización y verificar widget y layoutVersion=2
    await page.locator(`[data-desktop-tab="${desktop2Id}"]`).click();
    await expect(page.locator(`[data-desktop-board="${desktop2Id}"]`)).toHaveAttribute(
      "data-layout-version",
      "2",
    );
    await expect(page.locator("[data-widget-type='quick-launcher']")).toHaveCount(1);

    // Recargar y verificar persistencia real en BD
    await page.reload();
    await expect(page.locator(`[data-desktop-board="${desktop1Id}"]`)).toHaveAttribute(
      "data-layout-version",
      "2",
    );
    await expect(page.locator("[data-widget-type='clock']")).toHaveCount(1);
    await page.locator(`[data-desktop-tab="${desktop2Id}"]`).click();
    await expect(page.locator("[data-widget-type='quick-launcher']")).toHaveCount(1);

    const axeAfter = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axeAfter.violations).toEqual([]);
  });

  test("seguridad API: D-036 (403 sin X-Requested-With), tipo/tamaño inválido (400) y D-022 (404 escritorio ajeno)", async ({
    page,
  }) => {
    await signIn(page, userA);

    const noHeader = await page.request.post(`${APP}/api/v1/desktops/${desktop1Id}/widgets`, {
      headers: { "Content-Type": "application/json", Origin: APP },
      data: { type: "clock", size: "S" },
    });
    expect(noHeader.status()).toBe(403);

    const badType = await page.request.post(`${APP}/api/v1/desktops/${desktop1Id}/widgets`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
      data: { type: "no-existe", size: "S" },
    });
    expect(badType.status()).toBe(400);

    const foreign = await page.request.post(`${APP}/api/v1/desktops/${desktopBId}/widgets`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
      data: { type: "clock", size: "S" },
    });
    expect(foreign.status()).toBe(404);
  });
});
