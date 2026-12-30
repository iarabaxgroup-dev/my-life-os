import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import type { PrismaClient } from "@prisma/client";
import { hashPassword } from "../../src/server/auth/password";
import { E2E_DB_URL, newPrisma } from "../helpers/e2e-shell-seed";

const DB_URL = process.env.DATABASE_URL ?? E2E_DB_URL;

const APP_ORIGIN = `http://127.0.0.1:${process.env.E2E_APP_PORT ?? "3100"}`;
const PASSWORD = "Notif-E2E-Password-2026!";

const EMAIL_A = "notif-a-e2e@example.test";
const EMAIL_B = "notif-b-e2e@example.test";

let prisma: PrismaClient;
let userAId = "";
let userBId = "";

async function createAccount(email: string, displayName: string): Promise<string> {
  const passwordHash = await hashPassword(PASSWORD);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      displayName,
      instanceRole: "user",
      passwordNormalization: "nfc",
    },
  });
  const space = await prisma.space.create({
    data: { name: `Personal ${displayName}`, type: "personal", ownerId: user.id },
  });
  await prisma.spaceMember.create({
    data: { spaceId: space.id, userId: user.id, role: "owner" },
  });
  await prisma.userPreference.create({ data: { userId: user.id } });
  return user.id;
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel(/correo/i).fill(email);
  await page.getByLabel(/contraseña/i).fill(PASSWORD);
  await Promise.all([
    page.waitForURL(/\/inicio$/),
    page.getByRole("button", { name: /entrar|iniciar/i }).click(),
  ]);
}

test.beforeAll(async () => {
  prisma = newPrisma();
  const old = await prisma.user.findMany({
    where: { email: { in: [EMAIL_A, EMAIL_B] } },
    select: { id: true },
  });
  if (old.length > 0) {
    const oldIds = old.map((u) => u.id);
    await prisma.notification.deleteMany({ where: { userId: { in: oldIds } } });
    await prisma.notificationPreference.deleteMany({ where: { userId: { in: oldIds } } });
    await prisma.auditLog.deleteMany({ where: { userId: { in: oldIds } } });
    await prisma.space.deleteMany({ where: { ownerId: { in: oldIds } } });
    await prisma.user.deleteMany({ where: { id: { in: oldIds } } });
  }
  userAId = await createAccount(EMAIL_A, "Notif A");
  userBId = await createAccount(EMAIL_B, "Notif B");
});

test.afterAll(async () => {
  const ids = [userAId, userBId].filter(Boolean);
  if (ids.length > 0) {
    await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
    await prisma.notificationPreference.deleteMany({ where: { userId: { in: ids } } });
    await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } });
    await prisma.space.deleteMany({ where: { ownerId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
  await prisma.rateLimit.deleteMany({});
  await prisma.$disconnect();
});

test("F1-14: notificación de prueba del worker aparece en la UI, se marca leída, persisten preferencias y D-022/D-036", async ({
  page,
  browser,
}) => {
  // 1. Ejecutar el entrypoint real del worker para crear una notificación de prueba para A.
  execFileSync(
    "./node_modules/.bin/tsx",
    [
      "src/worker/index.ts",
      "--test-notification",
      EMAIL_A,
      "--dedupe-key",
      "e2e:worker:test:1",
      "--title",
      "Notificación real del worker E2E",
      "--body",
      "Generada por el proceso worker con node-cron.",
    ],
    {
      env: { ...process.env, DATABASE_URL: DB_URL },
      stdio: "pipe",
    },
  );

  // 2. A inicia sesión y abre /configuracion: ve la notificación sin leer en el panel.
  await signIn(page, EMAIL_A);
  await page.goto("/configuracion");

  const panel = page.locator("[data-notifications-panel]");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Notificación real del worker E2E");
  await expect(panel.locator("[data-notifications-unread-count='1']")).toBeVisible();

  const notifItem = panel.locator("[data-notification-id]").first();
  const notifId = await notifItem.getAttribute("data-notification-id");
  expect(notifId).toBeTruthy();

  // 3. Aislamiento D-022: B no ve la notificación de A y recibe 404 al intentar marcarla leída.
  const ctxB = await browser.newContext({ baseURL: APP_ORIGIN });
  const pageB = await ctxB.newPage();
  await signIn(pageB, EMAIL_B);
  const bList = await pageB.request.get("/api/v1/notifications");
  expect(bList.status()).toBe(200);
  const bJson = (await bList.json()) as { notifications: unknown[]; unreadCount: number };
  expect(bJson.notifications).toHaveLength(0);
  expect(bJson.unreadCount).toBe(0);

  const bCrossRead = await pageB.request.post(`/api/v1/notifications/${notifId}/read`, {
    headers: {
      origin: APP_ORIGIN,
      "x-requested-with": "myos",
      "content-type": "application/json",
    },
    data: {},
  });
  expect(bCrossRead.status()).toBe(404);

  // Guardia D-036 sin cabeceras CSRF → 403.
  const noCsrf = await pageB.request.post("/api/v1/notifications/read-all", {
    headers: { "content-type": "application/json" },
    data: {},
  });
  expect(noCsrf.status()).toBe(403);
  await ctxB.close();

  // 4. A marca la notificación como leída desde la UI.
  await notifItem.getByRole("button", { name: "Marcar leída" }).click();
  await expect(panel.locator("[data-notifications-unread-count='0']")).toBeVisible();
  await expect(notifItem).toHaveAttribute("data-notification-read", "true");

  // 5. A actualiza una preferencia en la UI y comprueba que persiste tras recargar.
  const sysRow = panel.locator("[data-preference-type='system.test']");
  const sysCheckbox = sysRow.locator("input[type='checkbox']");
  await expect(sysCheckbox).toBeChecked();
  await sysCheckbox.uncheck();
  await expect(panel).toContainText("Preferencia de notificación guardada.");

  await page.reload();
  await expect(
    page.locator("[data-preference-type='system.test'] input[type='checkbox']"),
  ).not.toBeChecked();
});
