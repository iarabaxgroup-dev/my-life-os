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

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.beforeAll(async () => {
  db = newPrisma();
  userA = await seedAccount(db, {
    email: `f211-a-${tag}@example.test`,
    spaceName: "Espacio F211 A",
  });
  userB = await seedAccount(db, {
    email: `f211-b-${tag}@example.test`,
    spaceName: "Espacio F211 B",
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
  desktopAId = dA.id;

  await db.userPreference.upsert({
    where: { userId: userA.userId },
    create: { userId: userA.userId, startDesktopId: dA.id },
    update: { startDesktopId: dA.id },
  });

  await db.widgetInstance.createMany({
    data: [
      {
        desktopId: dA.id,
        type: "clock",
        size: "S",
        layouts: {
          lg: { x: 0, y: 0, w: 3, h: 2 },
          md: { x: 0, y: 0, w: 4, h: 2 },
          sm: { x: 0, y: 0, w: 4, h: 2 },
        },
        config: {
          format24h: true,
          showSeconds: false,
          showDate: true,
          timezone: "Europe/Madrid",
        },
        appearance: { variant: "default", accent: null, showHeader: true },
        hidden: false,
      },
      {
        desktopId: dA.id,
        type: "quick-notes",
        size: "M",
        layouts: {
          lg: { x: 3, y: 0, w: 5, h: 3 },
          md: { x: 4, y: 0, w: 4, h: 3 },
          sm: { x: 0, y: 2, w: 4, h: 3 },
        },
        config: { title: "Notas rápidas", placeholder: "Apunta algo rápido…" },
        appearance: { variant: "default", accent: null, showHeader: true },
        hidden: false,
      },
      {
        desktopId: dA.id,
        type: "quick-launcher",
        size: "M",
        layouts: {
          lg: { x: 8, y: 0, w: 4, h: 3 },
          md: { x: 0, y: 3, w: 4, h: 3 },
          sm: { x: 0, y: 5, w: 4, h: 2 },
        },
        config: {
          columns: 2,
          items: [
            { label: "Finanzas", href: "/finanzas" },
            { label: "Docs externas", href: "https://example.com" },
          ],
        },
        appearance: { variant: "default", accent: null, showHeader: true },
        hidden: false,
      },
    ],
  });
});

test.afterAll(async () => {
  if (db) {
    for (const acc of [userA, userB]) {
      if (acc?.userId) {
        await db.note.deleteMany({ where: { userId: acc.userId } });
        await db.auditLog.deleteMany({ where: { userId: acc.userId } });
        await db.space.deleteMany({ where: { ownerId: acc.userId } });
        await db.user.deleteMany({ where: { id: acc.userId } });
      }
    }
    await db.$disconnect();
  }
});

test.describe("F2-11: widgets base interactivos (reloj, notas rápidas en Note, lanzador)", () => {
  test("interacción fuera de modo edición, persistencia tras recarga y WCAG AA sin violaciones", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, userA);
    await page.goto("/inicio");

    await expect(page.locator(`[data-desktop-board="${desktopAId}"]`)).toBeVisible();

    // 1. Reloj en vivo con Europe/Madrid
    const clockBody = page.locator("[data-widget-body='clock']");
    await expect(clockBody).toHaveAttribute("data-clock-timezone", "Europe/Madrid");
    await expect(clockBody.locator("[data-clock-time]")).not.toHaveText("--:--");

    // 2. Notas rápidas interactivas FUERA de modo edición: crear, fijar, editar y comprobar persistencia tras reload
    await page.locator("[data-quick-note-input]").fill("Revisar factura de luz");
    await page.locator("[data-quick-note-submit]").click();
    await expect(page.locator("[data-quick-notes-list]")).toContainText("Revisar factura de luz");

    const firstNote = page.locator("[data-note-item]").first();
    await firstNote.locator("[data-note-pin]").click();
    await expect(firstNote).toHaveAttribute("data-note-pinned", "true");

    await firstNote.locator("[data-note-edit]").click();
    await firstNote.locator("[data-note-edit-input]").fill("Factura de luz revisada");
    await firstNote.locator("[data-note-edit-save]").click();
    await expect(page.locator("[data-quick-notes-list]")).toContainText("Factura de luz revisada");

    // Recarga completa → persistido en tabla Note
    await page.reload();
    await expect(page.locator("[data-quick-notes-list]")).toContainText("Factura de luz revisada");
    await expect(page.locator("[data-note-item]").first()).toHaveAttribute(
      "data-note-pinned",
      "true",
    );

    // 3. Lanzador de accesos rápidos: enlace interno y enlace externo con noopener noreferrer
    const extLink = page.locator("[data-launcher-link='external']").first();
    await expect(extLink).toHaveAttribute("href", "https://example.com");
    await expect(extLink).toHaveAttribute("rel", "noopener noreferrer");
    const intLink = page.locator("[data-launcher-link='internal']").first();
    await expect(intLink).toHaveAttribute("href", "/finanzas");

    // 4. axe WCAG 2.0 A/AA
    const axeRes = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axeRes.violations).toEqual([]);

    // 5. Borrar nota rápida
    await page.locator("[data-note-delete]").first().click();
    await expect(page.locator("[data-note-item]")).toHaveCount(0);
  });

  test("seguridad API /api/v1/notes: D-036 (403), Zod .strict() (400) y D-022 (404 entre usuarios)", async ({
    page,
  }) => {
    await signIn(page, userA);

    const noHeader = await page.request.post(`${APP}/api/v1/notes`, {
      headers: { "Content-Type": "application/json", Origin: APP },
      data: { content: "Sin header" },
    });
    expect(noHeader.status()).toBe(403);

    const badBody = await page.request.post(`${APP}/api/v1/notes`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
      data: { content: "Ok", extra: true },
    });
    expect(badBody.status()).toBe(400);

    const createdRes = await page.request.post(`${APP}/api/v1/notes`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
      data: { content: "Nota privada de A" },
    });
    expect(createdRes.status()).toBe(201);
    const { note } = (await createdRes.json()) as { note: { id: string } };

    // Cambiar a usuario B → PATCH y DELETE sobre nota de A devuelven 404 (D-022)
    await signIn(page, userB);
    const patchForeign = await page.request.patch(`${APP}/api/v1/notes/${note.id}`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
      data: { content: "Intento ajeno" },
    });
    expect(patchForeign.status()).toBe(404);

    const delForeign = await page.request.delete(`${APP}/api/v1/notes/${note.id}`, {
      headers: { "Content-Type": "application/json", Origin: APP, "X-Requested-With": "myos" },
    });
    expect(delForeign.status()).toBe(404);
  });
});
