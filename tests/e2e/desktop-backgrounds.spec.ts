import AxeBuilder from "@axe-core/playwright";
import type { PrismaClient } from "@prisma/client";
import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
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
let clockWidgetAId: string;
const createdStorageKeys: string[] = [];

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.beforeAll(async () => {
  db = newPrisma();
  userA = await seedAccount(db, {
    email: `f206-a-${tag}@example.test`,
    spaceName: "Espacio F206 A",
  });
  userB = await seedAccount(db, {
    email: `f206-b-${tag}@example.test`,
    spaceName: "Espacio F206 B",
  });

  const desktopA = await db.desktop.create({
    data: {
      spaceId: userA.spaceId!,
      userId: userA.userId,
      name: "General",
      icon: "home",
      position: 0,
      isDefault: true,
    },
  });
  desktopAId = desktopA.id;
  await db.userPreference.upsert({
    where: { userId: userA.userId },
    create: { userId: userA.userId, startDesktopId: desktopA.id },
    update: { startDesktopId: desktopA.id },
  });

  const clock = await db.widgetInstance.create({
    data: {
      desktopId: desktopA.id,
      type: "clock",
      size: "S",
      layouts: {
        lg: { x: 0, y: 0, w: 4, h: 2 },
        md: { x: 0, y: 0, w: 4, h: 2 },
        sm: { x: 0, y: 0, w: 4, h: 2 },
      },
      config: { format24h: true, showSeconds: false, showDate: true },
      appearance: { variant: "default", accent: null, showHeader: true },
      hidden: false,
    },
  });
  clockWidgetAId = clock.id;

  const desktopB = await db.desktop.create({
    data: {
      spaceId: userB.spaceId!,
      userId: userB.userId,
      name: "General B",
      icon: "home",
      position: 0,
      isDefault: true,
    },
  });
  desktopBId = desktopB.id;
});

test.afterAll(async () => {
  if (db) {
    const userIds = [userA?.userId, userB?.userId].filter(Boolean);
    const spaceIds = [userA?.spaceId, userB?.spaceId].filter((v): v is string => Boolean(v));
    if (spaceIds.length > 0) {
      const files = await db.fileObject.findMany({
        where: { spaceId: { in: spaceIds } },
        select: { storageKey: true },
      });
      for (const f of files) createdStorageKeys.push(f.storageKey);
    }
    if (userIds.length > 0) {
      await db.rateLimit.deleteMany({ where: { key: { contains: userA.userId } } });
      await db.auditLog.deleteMany({ where: { userId: { in: userIds } } });
      await db.space.deleteMany({ where: { ownerId: { in: userIds } } });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await db.$disconnect();
  }
  const dataDir = process.env.DATA_DIR;
  if (dataDir) {
    for (const key of createdStorageKeys) {
      await rm(path.join(dataDir, "uploads", key), { force: true }).catch(() => {});
    }
  }
});

test.describe("F2-06: fondos por escritorio, imagen vía /api/v1/files y tinte Strong (D-039)", () => {
  test("aplica preset y foto subida (con tinte Strong automático y axe AA) y persiste tras recarga", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, userA);
    await page.goto("/inicio");

    const board = page.locator(`[data-desktop-board="${desktopAId}"]`);
    await expect(board).toBeVisible();
    await expect(board).toHaveAttribute("data-desktop-background-kind", "none");
    await expect(board).toHaveAttribute("data-desktop-background-photo", "false");

    // 1. Elegir preset Aurora
    await page.locator("[data-open-background-dialog]").click();
    const dialog = page.locator("[data-desktop-background-dialog]");
    await expect(dialog).toBeVisible();
    await dialog.locator('[data-bg-kind-option="preset"]').click();
    await dialog.locator('[data-bg-preset="aurora"]').click();
    await dialog.locator("[data-bg-save]").click();
    await expect(dialog).toHaveCount(0);
    await expect(board).toHaveAttribute("data-desktop-background-kind", "preset");
    await expect(board.locator("[data-desktop-background-layer]")).toBeVisible();

    // 2. Subir imagen PNG válida (vía POST /api/v1/files con kind="background") y guardarla como fondo
    const pngBuffer = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 4,
        background: { r: 24, g: 82, b: 148, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    await page.locator("[data-open-background-dialog]").click();
    await expect(dialog).toBeVisible();
    await dialog.locator('[data-bg-kind-option="image"]').click();
    await dialog.locator("[data-bg-file-input]").setInputFiles({
      name: "fondo-prueba.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });
    const uploadedNotice = dialog.locator("[data-bg-uploaded-file]");
    await expect(uploadedNotice).toBeVisible();
    const uploadedFileId = await uploadedNotice.getAttribute("data-bg-uploaded-file");
    expect(uploadedFileId).toBeTruthy();

    await dialog.locator("[data-bg-save]").click();
    await expect(dialog).toHaveCount(0);

    // Verificar fondo foto, URL privada /api/v1/files/:id y tinte Strong automático (D-039)
    await expect(board).toHaveAttribute("data-desktop-background-kind", "image");
    await expect(board).toHaveAttribute("data-desktop-background-photo", "true");
    const bgStyle = await board
      .locator("[data-desktop-background-layer]")
      .evaluate((el) => (el as HTMLElement).style.backgroundImage);
    expect(bgStyle).toContain(`/api/v1/files/${uploadedFileId}`);

    const clockFrame = board.locator(`[data-widget-frame="${clockWidgetAId}"]`);
    await expect(clockFrame).toHaveAttribute("data-widget-strong-forced", "true");
    await expect(clockFrame).toHaveAttribute("data-widget-effective-variant", "strong");

    // Verificar accesibilidad WCAG AA con fondo de foto activo
    const axeRes = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axeRes.violations).toEqual([]);

    // Recargar y comprobar persistencia
    await page.reload();
    await expect(board).toHaveAttribute("data-desktop-background-kind", "image");
    await expect(board).toHaveAttribute("data-desktop-background-photo", "true");
    await expect(board.locator(`[data-widget-frame="${clockWidgetAId}"]`)).toHaveAttribute(
      "data-widget-strong-forced",
      "true",
    );

    // 3. Aislamiento D-022: usuario B no puede leer el archivo ni asignarlo a su escritorio (404)
    const fileResB = await request.get(`${APP}/api/v1/files/${uploadedFileId}`, {
      headers: { cookie: `mlos_session=${userB.token}` },
    });
    expect(fileResB.status()).toBe(404);

    const assignResB = await request.patch(`${APP}/api/v1/desktops/${desktopBId}`, {
      headers: {
        cookie: `mlos_session=${userB.token}`,
        origin: APP,
        "x-requested-with": "myos",
        "content-type": "application/json",
      },
      data: {
        background: {
          kind: "image",
          fileId: uploadedFileId,
          fit: "cover",
          position: "center",
          dim: 0.25,
        },
      },
    });
    expect(assignResB.status()).toBe(404);
  });
});
