import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { PrismaClient } from "@prisma/client";
import { newPrisma, seedAccount, type SeededAccount } from "../helpers/e2e-shell-seed";

test.describe.configure({ mode: "serial", retries: 0 });

const PORT = Number(process.env.E2E_APP_PORT || 3100);
const APP = `http://127.0.0.1:${PORT}`;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const runTag = Date.now().toString(36);

let db: PrismaClient;
let userA: SeededAccount;
let userB: SeededAccount;
let taskAId: string;
let taskBId: string;

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.describe("F3-03 Recordatorios (Reminder + notificaciones)", () => {
  test.beforeAll(async () => {
    db = newPrisma();
    userA = await seedAccount(db, {
      email: `f303-a-${runTag}@example.test`,
      spaceName: "Espacio F303 A",
    });
    userB = await seedAccount(db, {
      email: `f303-b-${runTag}@example.test`,
      spaceName: "Espacio F303 B",
    });

    const tA = await db.task.create({
      data: { spaceId: userA.spaceId!, title: "Entregar informe trimestral" },
    });
    taskAId = tA.id;
    const tB = await db.task.create({
      data: { spaceId: userB.spaceId!, title: "Tarea privada B" },
    });
    taskBId = tB.id;
  });

  test.afterAll(async () => {
    const userIds = [userA?.userId, userB?.userId].filter(Boolean) as string[];
    const spaceIds = [userA?.spaceId, userB?.spaceId].filter(Boolean) as string[];
    if (userIds.length > 0) {
      await db.notification.deleteMany({ where: { userId: { in: userIds } } });
      await db.notificationPreference.deleteMany({ where: { userId: { in: userIds } } });
      await db.auditLog.deleteMany({ where: { userId: { in: userIds } } });
    }
    if (spaceIds.length > 0) {
      await db.reminder.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.task.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.space.deleteMany({ where: { id: { in: spaceIds } } });
    }
    if (userIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await db?.$disconnect();
  });

  test("crea recordatorio personalizado y de tarea, edita, filtra, persiste y pasa WCAG 2.1 AA", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signIn(page, userA);

    await page.goto(`${APP}/organizacion`);
    await expect(page.getByRole("heading", { level: 1, name: "Organización" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    await page.getByRole("tab", { name: /Recordatorios/i }).click();

    // Crear recordatorio vinculado a tarea
    await page.getByLabel("Título del recordatorio").fill("Revisar cifras antes de enviar");
    await page.getByLabel("Tipo de recordatorio").selectOption("task");
    await page.getByLabel("Tarea asociada").selectOption(taskAId);
    await page.getByLabel("Fecha y hora del aviso (UTC)").fill("2027-09-15T10:30");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/api/v1/reminders") && r.request().method() === "POST" && r.ok(),
      ),
      page.getByRole("button", { name: "Crear recordatorio" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Revisar cifras antes de enviar" })).toBeVisible();

    // Crear recordatorio personalizado
    await page.getByLabel("Título del recordatorio").fill("Renovar DNI");
    await page.getByLabel("Tipo de recordatorio").selectOption("custom");
    await page.getByLabel("Fecha y hora del aviso (UTC)").fill("2027-10-01T08:00");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/api/v1/reminders") && r.request().method() === "POST" && r.ok(),
      ),
      page.getByRole("button", { name: "Crear recordatorio" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Renovar DNI" })).toBeVisible();

    // Editar título del recordatorio personalizado
    await page.getByRole("button", { name: "Editar recordatorio Renovar DNI" }).click();
    await page.getByLabel("Editar título del recordatorio").fill("Renovar DNI con cita");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/reminders/") && r.request().method() === "PATCH" && r.ok(),
      ),
      page.getByRole("button", { name: "Guardar cambios" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Renovar DNI con cita" })).toBeVisible();

    // Recarga y persistencia
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: /Recordatorios/i }).click();
    await expect(page.locator("li p", { hasText: "Revisar cifras antes de enviar" })).toBeVisible();
    await expect(page.locator("li p", { hasText: "Renovar DNI con cita" })).toBeVisible();

    // Filtro en vivo por tipo
    await page.getByLabel("Filtrar recordatorios por tipo").selectOption("task");
    await expect(page.locator("li p", { hasText: "Revisar cifras antes de enviar" })).toBeVisible();
    await expect(page.locator("li p", { hasText: "Renovar DNI con cita" })).toBeHidden();
    await page.getByLabel("Filtrar recordatorios por tipo").selectOption("");

    // WCAG 2.0 + 2.1 A/AA en la pestaña Recordatorios
    const a11y = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(a11y.violations).toEqual([]);

    // Borrar ambos recordatorios
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/v1/reminders/") && r.request().method() === "DELETE" && r.ok(),
      ),
      page.getByRole("button", { name: "Borrar recordatorio Renovar DNI con cita" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Renovar DNI con cita" })).toBeHidden();

    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/v1/reminders/") && r.request().method() === "DELETE" && r.ok(),
      ),
      page
        .getByRole("button", { name: "Borrar recordatorio Revisar cifras antes de enviar" })
        .click(),
    ]);
    await expect(page.locator("li p", { hasText: "Revisar cifras antes de enviar" })).toBeHidden();
  });

  test("seguridad API /api/v1/reminders: CSRF D-036 (403), Zod .strict() (400), D-022 (404) y no-store", async ({
    request,
  }) => {
    const cookieA = `mlos_session=${userA.token}`;
    const cookieB = `mlos_session=${userB.token}`;

    // Sin X-Requested-With -> 403
    const csrfRes = await request.post(`${APP}/api/v1/reminders`, {
      headers: { Cookie: cookieA, Origin: APP, "Content-Type": "application/json" },
      data: { title: "Bloqueado", remindAt: "2027-09-01T10:00:00.000Z" },
    });
    expect(csrfRes.status()).toBe(403);

    // Zod .strict() -> 400
    const strictRes = await request.post(`${APP}/api/v1/reminders`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: { title: "Ok", remindAt: "2027-09-01T10:00:00.000Z", extra: "nope" },
    });
    expect(strictRes.status()).toBe(400);

    // Referencia a tarea de otro Space -> 404 (D-022)
    const crossTaskRes = await request.post(`${APP}/api/v1/reminders`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: {
        title: "Cruzado",
        entityType: "task",
        entityId: taskBId,
        remindAt: "2027-09-01T10:00:00.000Z",
      },
    });
    expect(crossTaskRes.status()).toBe(404);

    // Crear con User A y verificar Cache-Control: no-store
    const createdRes = await request.post(`${APP}/api/v1/reminders`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: {
        title: "Recordatorio privado A",
        entityType: "task",
        entityId: taskAId,
        remindAt: "2027-09-01T10:00:00.000Z",
      },
    });
    expect(createdRes.status()).toBe(201);
    expect(createdRes.headers()["cache-control"]).toContain("no-store");
    const { reminder } = (await createdRes.json()) as { reminder: { id: string } };

    // D-022: User B -> 404 en GET, PATCH y DELETE
    expect(
      (
        await request.get(`${APP}/api/v1/reminders/${reminder.id}`, {
          headers: { Cookie: cookieB },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.patch(`${APP}/api/v1/reminders/${reminder.id}`, {
          headers: {
            Cookie: cookieB,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { title: "Hack" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.delete(`${APP}/api/v1/reminders/${reminder.id}`, {
          headers: {
            Cookie: cookieB,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
        })
      ).status(),
    ).toBe(404);

    // Limpieza con User A
    const delRes = await request.delete(`${APP}/api/v1/reminders/${reminder.id}`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
    });
    expect(delRes.status()).toBe(200);
  });
});
