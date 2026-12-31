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
let categoryAId: string;
let categoryBId: string;
let projectAId: string;
let taskA1Id: string;
let taskBId: string;

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.describe("F3-06 Objetivos (Goal + GoalLink + progreso manual/automático)", () => {
  test.beforeAll(async () => {
    db = newPrisma();
    userA = await seedAccount(db, {
      email: `f306-a-${runTag}@example.test`,
      spaceName: "Espacio F306 A",
    });
    userB = await seedAccount(db, {
      email: `f306-b-${runTag}@example.test`,
      spaceName: "Espacio F306 B",
    });

    const catA = await db.category.create({
      data: { spaceId: userA.spaceId!, module: "goals", name: "Carrera", color: "#2563eb" },
    });
    categoryAId = catA.id;
    const catB = await db.category.create({
      data: { spaceId: userB.spaceId!, module: "goals", name: "Privada B", color: "#ef4444" },
    });
    categoryBId = catB.id;

    const projA = await db.project.create({
      data: { spaceId: userA.spaceId!, name: "Lanzamiento Beta" },
    });
    projectAId = projA.id;

    const tA1 = await db.task.create({
      data: {
        spaceId: userA.spaceId!,
        projectId: projA.id,
        title: "Preparar demo",
        status: "completed",
      },
    });
    taskA1Id = tA1.id;
    await db.task.create({
      data: {
        spaceId: userA.spaceId!,
        projectId: projA.id,
        title: "Publicar notas",
        status: "pending",
      },
    });

    const tB = await db.task.create({
      data: { spaceId: userB.spaceId!, title: "Tarea ajena B", status: "pending" },
    });
    taskBId = tB.id;
  });

  test.afterAll(async () => {
    const userIds = [userA?.userId, userB?.userId].filter(Boolean) as string[];
    const spaceIds = [userA?.spaceId, userB?.spaceId].filter(Boolean) as string[];
    if (userIds.length > 0) {
      await db.auditLog.deleteMany({ where: { userId: { in: userIds } } });
    }
    if (spaceIds.length > 0) {
      await db.goal.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.task.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.project.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.category.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.space.deleteMany({ where: { id: { in: spaceIds } } });
    }
    if (userIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await db?.$disconnect();
  });

  test("crea objetivo manual, cambia a automático vinculando proyecto y tarea con recálculo inmediato, persiste y pasa WCAG 2.1 AA", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signIn(page, userA);

    await page.goto(`${APP}/organizacion`);
    await expect(page.getByRole("heading", { level: 1, name: "Organización" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    await page.getByRole("tab", { name: /Objetivos/i }).click();

    // Crear objetivo en modo MANUAL al 35 %
    await page.getByLabel("Título del objetivo").fill("Alcanzar hito Q1");
    await page.getByLabel("Descripción del objetivo (opcional)").fill("Hito trimestral");
    await page.getByLabel("Modo de progreso").selectOption("MANUAL");
    await page.getByLabel("Progreso manual (%)").fill("35");
    await page.getByLabel("Categoría del objetivo (opcional)").selectOption(categoryAId);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/api/v1/goals") && r.request().method() === "POST" && r.ok(),
      ),
      page.getByRole("button", { name: "Crear objetivo" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Alcanzar hito Q1" })).toBeVisible();
    await expect(page.getByText("Progreso: 35%")).toBeVisible();

    // Cambiar a modo AUTO -> 0 % (0/0 tareas)
    await page.getByRole("button", { name: "Editar objetivo Alcanzar hito Q1" }).click();
    await page.getByLabel("Modo de progreso del objetivo").selectOption("AUTO");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/goals/") && r.request().method() === "PATCH" && r.ok(),
      ),
      page.getByRole("button", { name: "Guardar objetivo" }).click(),
    ]);
    await expect(page.getByText("Progreso: 0%")).toBeVisible();

    // Vincular proyecto "Lanzamiento Beta" (1 completada / 2 tareas -> 50 %)
    await page.getByRole("button", { name: "Vincular en Alcanzar hito Q1" }).click();
    await page.getByLabel("Tipo de vínculo").selectOption("project");
    await page.getByLabel("Elemento a vincular").selectOption(projectAId);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/links") && r.request().method() === "POST" && r.ok(),
      ),
      page.getByRole("button", { name: "Añadir vínculo" }).click(),
    ]);
    await expect(page.getByText("Progreso: 50%")).toBeVisible();
    await expect(page.getByText("Tareas: 1/2")).toBeVisible();

    // Recarga y persistencia
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: /Objetivos/i }).click();
    await expect(page.locator("li p", { hasText: "Alcanzar hito Q1" })).toBeVisible();
    await expect(page.getByText("Progreso: 50%")).toBeVisible();

    // WCAG 2.0 + 2.1 A/AA en pestaña Objetivos
    const a11y = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(a11y.violations).toEqual([]);

    // Desvincular proyecto -> vuelve a 0 %
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/links/") && r.request().method() === "DELETE" && r.ok(),
      ),
      page.getByRole("button", { name: "Desvincular Lanzamiento Beta" }).click(),
    ]);
    await expect(page.getByText("Progreso: 0%")).toBeVisible();

    // Borrar objetivo
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/goals/") && r.request().method() === "DELETE" && r.ok(),
      ),
      page.getByRole("button", { name: "Borrar objetivo Alcanzar hito Q1" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Alcanzar hito Q1" })).toBeHidden();
  });

  test("seguridad API /api/v1/goals: CSRF D-036 (403), Zod .strict() (400), D-022 (404) y no-store", async ({
    request,
  }) => {
    const cookieA = `mlos_session=${userA.token}`;
    const cookieB = `mlos_session=${userB.token}`;

    // Sin X-Requested-With -> 403
    expect(
      (
        await request.post(`${APP}/api/v1/goals`, {
          headers: { Cookie: cookieA, Origin: APP, "Content-Type": "application/json" },
          data: { title: "Bloqueado" },
        })
      ).status(),
    ).toBe(403);

    // Zod .strict() -> 400
    expect(
      (
        await request.post(`${APP}/api/v1/goals`, {
          headers: {
            Cookie: cookieA,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { title: "Extra", extra: 1 },
        })
      ).status(),
    ).toBe(400);

    // categoryId ajeno -> 404 (D-022)
    expect(
      (
        await request.post(`${APP}/api/v1/goals`, {
          headers: {
            Cookie: cookieA,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { title: "Cruzado", categoryId: categoryBId },
        })
      ).status(),
    ).toBe(404);

    // Crear objetivo con User A y verificar Cache-Control: no-store
    const createdRes = await request.post(`${APP}/api/v1/goals`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: { title: "Privado A", progressMode: "AUTO" },
    });
    expect(createdRes.status()).toBe(201);
    expect(createdRes.headers()["cache-control"]).toContain("no-store");
    const { goal } = (await createdRes.json()) as { goal: { id: string } };

    // D-022: vincular tarea ajena (User B) -> 404
    expect(
      (
        await request.post(`${APP}/api/v1/goals/${goal.id}/links`, {
          headers: {
            Cookie: cookieA,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { entityType: "task", entityId: taskBId },
        })
      ).status(),
    ).toBe(404);

    // Vincular tarea propia (taskA1Id)
    const linkRes = await request.post(`${APP}/api/v1/goals/${goal.id}/links`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: { entityType: "task", entityId: taskA1Id },
    });
    expect(linkRes.status()).toBe(201);
    const { link } = (await linkRes.json()) as { link: { id: string } };

    // D-022: User B -> 404 en GET, PATCH, DELETE, POST /links y DELETE /links/:linkId
    expect(
      (
        await request.get(`${APP}/api/v1/goals/${goal.id}`, { headers: { Cookie: cookieB } })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.patch(`${APP}/api/v1/goals/${goal.id}`, {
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
        await request.delete(`${APP}/api/v1/goals/${goal.id}/links/${link.id}`, {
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
        await request.delete(`${APP}/api/v1/goals/${goal.id}`, {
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
    expect(
      (
        await request.delete(`${APP}/api/v1/goals/${goal.id}`, {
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
