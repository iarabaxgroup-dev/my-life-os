import AxeBuilder from "@axe-core/playwright";
import type { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { newPrisma, seedAccount, type SeededAccount } from "../helpers/e2e-shell-seed";

test.describe.configure({ mode: "serial", retries: 0 });

const PORT = Number(process.env.E2E_APP_PORT || 3100);
const APP = `http://127.0.0.1:${PORT}`;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const runTag = Date.now().toString(36);

let db: PrismaClient;
let userA: SeededAccount;
let userB: SeededAccount;
let projectAId: string;
let categoryAId: string;
let tagAId: string;

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.describe("F3-02 Tareas y subtareas (Task + TaskTag)", () => {
  test.beforeAll(async () => {
    db = newPrisma();
    userA = await seedAccount(db, {
      email: `f302-a-${runTag}@example.test`,
      spaceName: "Espacio F302 A",
    });
    userB = await seedAccount(db, {
      email: `f302-b-${runTag}@example.test`,
      spaceName: "Espacio F302 B",
    });

    const p = await db.project.create({
      data: { spaceId: userA.spaceId!, name: "Proyecto Alfa", color: "#6366f1" },
    });
    projectAId = p.id;
    const c = await db.category.create({
      data: { spaceId: userA.spaceId!, module: "tasks", name: "Desarrollo", color: "#3b82f6" },
    });
    categoryAId = c.id;
    const tg = await db.tag.create({
      data: { spaceId: userA.spaceId!, name: "foco" },
    });
    tagAId = tg.id;
  });

  test.afterAll(async () => {
    const userIds = [userA?.userId, userB?.userId].filter(Boolean) as string[];
    const spaceIds = [userA?.spaceId, userB?.spaceId].filter(Boolean) as string[];
    if (userIds.length > 0) {
      await db.auditLog.deleteMany({ where: { userId: { in: userIds } } });
    }
    if (spaceIds.length > 0) {
      await db.task.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.project.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.category.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.tag.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.space.deleteMany({ where: { id: { in: spaceIds } } });
    }
    if (userIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await db?.$disconnect();
  });

  test("crea tarea y subtarea con proyecto/categoría/etiqueta, filtra, completa/reabre, persiste y pasa WCAG 2.1 AA", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signIn(page, userA);

    await page.goto(`${APP}/organizacion`);
    await expect(page.getByRole("heading", { level: 1, name: "Organización" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    await page.getByRole("tab", { name: /Tareas/i }).click();

    // Crear tarea principal
    await page.getByLabel("Título de la tarea").fill("Diseñar módulo tareas");
    await page.getByLabel("Descripción de la tarea (opcional)").fill("Modelo, API y UI");
    await page.getByLabel("Prioridad", { exact: true }).selectOption("1");
    await page.getByLabel("Fecha de vencimiento (opcional)").fill("2027-07-01");
    await page.getByLabel("Proyecto (opcional)").selectOption(projectAId);
    await page.getByLabel("Categoría (opcional)").selectOption(categoryAId);
    await page.getByLabel("#foco").check();
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/api/v1/tasks") && r.request().method() === "POST" && r.ok(),
      ),
      page.getByRole("button", { name: "Crear tarea" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Diseñar módulo tareas" })).toBeVisible();

    // Crear subtarea
    await page.getByLabel("Título de la tarea").fill("Escribir pruebas E2E");
    await page
      .getByLabel("Tarea padre / subtarea de (opcional)")
      .selectOption({ label: "Diseñar módulo tareas" });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/api/v1/tasks") && r.request().method() === "POST" && r.ok(),
      ),
      page.getByRole("button", { name: "Crear tarea" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Escribir pruebas E2E" })).toBeVisible();

    // Completar y verificar persistencia tras recarga
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/tasks/") && r.request().method() === "PATCH" && r.ok(),
      ),
      page.getByRole("button", { name: "Completar tarea Diseñar módulo tareas" }).click(),
    ]);
    await expect(
      page.getByRole("button", { name: "Reabrir tarea Diseñar módulo tareas" }),
    ).toBeVisible();

    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: /Tareas/i }).click();
    await expect(
      page.getByRole("button", { name: "Reabrir tarea Diseñar módulo tareas" }),
    ).toBeVisible();
    await expect(page.locator("li p", { hasText: "Escribir pruebas E2E" })).toBeVisible();

    // Filtros en vivo
    await page.getByLabel("Buscar tareas").fill("pruebas E2E");
    await expect(page.locator("li p", { hasText: "Escribir pruebas E2E" })).toBeVisible();
    await page.getByLabel("Buscar tareas").fill("");

    await page.getByLabel("Filtrar por estado").selectOption("completed");
    await expect(page.locator("li p", { hasText: "Diseñar módulo tareas" })).toBeVisible();
    await page.getByLabel("Filtrar por estado").selectOption("");

    // WCAG 2.0 + 2.1 A/AA en la pestaña Tareas
    const a11y = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(a11y.violations).toEqual([]);

    // Borrar subtarea y tarea
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/tasks/") && r.request().method() === "DELETE" && r.ok(),
      ),
      page.getByRole("button", { name: "Borrar tarea Escribir pruebas E2E" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Escribir pruebas E2E" })).toBeHidden();

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/tasks/") && r.request().method() === "DELETE" && r.ok(),
      ),
      page.getByRole("button", { name: "Borrar tarea Diseñar módulo tareas" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Diseñar módulo tareas" })).toBeHidden();
  });

  test("seguridad API /api/v1/tasks: CSRF D-036 (403), Zod .strict() (400), aislamiento D-022 (404) y no-store", async ({
    request,
  }) => {
    const cookieA = `mlos_session=${userA.token}`;
    const cookieB = `mlos_session=${userB.token}`;

    // D-036 sin X-Requested-With -> 403
    const csrfRes = await request.post(`${APP}/api/v1/tasks`, {
      headers: { Cookie: cookieA, Origin: APP, "Content-Type": "application/json" },
      data: { title: "Bloqueada" },
    });
    expect(csrfRes.status()).toBe(403);

    // Zod .strict() -> 400
    const strictRes = await request.post(`${APP}/api/v1/tasks`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: { title: "Ok", extra: "nope" },
    });
    expect(strictRes.status()).toBe(400);

    // Crear con User A y validar Cache-Control: no-store
    const createdRes = await request.post(`${APP}/api/v1/tasks`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: { title: "Privada A", priority: 2, tagIds: [tagAId] },
    });
    expect(createdRes.status()).toBe(201);
    expect(createdRes.headers()["cache-control"]).toContain("no-store");
    const { task } = (await createdRes.json()) as { task: { id: string } };

    // D-022: User B -> 404 en GET, PATCH, DELETE y referencia cruzada
    expect(
      (
        await request.get(`${APP}/api/v1/tasks/${task.id}`, { headers: { Cookie: cookieB } })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.patch(`${APP}/api/v1/tasks/${task.id}`, {
          headers: {
            Cookie: cookieB,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { status: "completed" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.delete(`${APP}/api/v1/tasks/${task.id}`, {
          headers: {
            Cookie: cookieB,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.post(`${APP}/api/v1/tasks`, {
          headers: {
            Cookie: cookieB,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { title: "Cross", projectId: projectAId },
        })
      ).status(),
    ).toBe(404);

    // Cleanup
    expect(
      (
        await request.delete(`${APP}/api/v1/tasks/${task.id}`, {
          headers: {
            Cookie: cookieA,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
        })
      ).status(),
    ).toBe(200);
  });
});
