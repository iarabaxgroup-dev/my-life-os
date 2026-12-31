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

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.describe("F3-05 Hábitos y rachas (Habit + HabitLog)", () => {
  test.beforeAll(async () => {
    db = newPrisma();
    userA = await seedAccount(db, {
      email: `f305-a-${runTag}@example.test`,
      spaceName: "Espacio F305 A",
    });
    userB = await seedAccount(db, {
      email: `f305-b-${runTag}@example.test`,
      spaceName: "Espacio F305 B",
    });

    const catA = await db.category.create({
      data: { spaceId: userA.spaceId!, module: "habits", name: "Bienestar", color: "#10b981" },
    });
    categoryAId = catA.id;
    const catB = await db.category.create({
      data: { spaceId: userB.spaceId!, module: "habits", name: "Privada B", color: "#ef4444" },
    });
    categoryBId = catB.id;
  });

  test.afterAll(async () => {
    const userIds = [userA?.userId, userB?.userId].filter(Boolean) as string[];
    const spaceIds = [userA?.spaceId, userB?.spaceId].filter(Boolean) as string[];
    if (userIds.length > 0) {
      await db.auditLog.deleteMany({ where: { userId: { in: userIds } } });
    }
    if (spaceIds.length > 0) {
      await db.habit.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.category.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.space.deleteMany({ where: { id: { in: spaceIds } } });
    }
    if (userIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await db?.$disconnect();
  });

  test("crea hábito, marca cumplimiento diario con racha inmediata, edita, archiva, persiste y pasa WCAG 2.1 AA", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signIn(page, userA);

    await page.goto(`${APP}/organizacion`);
    await expect(page.getByRole("heading", { level: 1, name: "Organización" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    await page.getByRole("tab", { name: /Hábitos/i }).click();

    // Crear hábito diario
    await page.getByLabel("Nombre del hábito").fill("Caminar 30 minutos");
    await page.getByLabel("Descripción del hábito (opcional)").fill("Paseo matinal");
    await page.getByLabel("Frecuencia").selectOption("daily");
    await page.getByLabel("Categoría del hábito (opcional)").selectOption(categoryAId);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/api/v1/habits") && r.request().method() === "POST" && r.ok(),
      ),
      page.getByRole("button", { name: "Crear hábito" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Caminar 30 minutos" })).toBeVisible();
    await expect(page.getByText("Racha actual: 0")).toBeVisible();

    // Marcar hoy -> racha sube inmediatamente a 1
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith("/logs") && r.request().method() === "POST" && r.ok(),
      ),
      page.getByRole("button", { name: "Marcar hoy Caminar 30 minutos" }).click(),
    ]);
    await expect(page.getByText("Racha actual: 1")).toBeVisible();
    await expect(page.getByText("Mejor racha: 1")).toBeVisible();

    // Editar nombre
    await page.getByRole("button", { name: "Editar hábito Caminar 30 minutos" }).click();
    await page.getByLabel("Editar nombre del hábito").fill("Caminar 30 min al aire libre");
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/habits/") && r.request().method() === "PATCH" && r.ok(),
      ),
      page.getByRole("button", { name: "Guardar hábito" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Caminar 30 min al aire libre" })).toBeVisible();

    // Recarga y persistencia
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: /Hábitos/i }).click();
    await expect(page.locator("li p", { hasText: "Caminar 30 min al aire libre" })).toBeVisible();
    await expect(page.getByText("Racha actual: 1")).toBeVisible();

    // WCAG 2.0 + 2.1 A/AA en la pestaña Hábitos
    const a11y = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(a11y.violations).toEqual([]);

    // Archivar y mostrar archivados
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/habits/") && r.request().method() === "PATCH" && r.ok(),
      ),
      page.getByRole("button", { name: "Archivar hábito Caminar 30 min al aire libre" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Caminar 30 min al aire libre" })).toBeHidden();
    await page.getByLabel("Mostrar hábitos archivados").check();
    await expect(page.locator("li p", { hasText: "Caminar 30 min al aire libre" })).toBeVisible();

    // Borrar
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/habits/") && r.request().method() === "DELETE" && r.ok(),
      ),
      page.getByRole("button", { name: "Borrar hábito Caminar 30 min al aire libre" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Caminar 30 min al aire libre" })).toBeHidden();
  });

  test("seguridad API /api/v1/habits: CSRF D-036 (403), Zod .strict() (400), D-022 (404) y no-store", async ({
    request,
  }) => {
    const cookieA = `mlos_session=${userA.token}`;
    const cookieB = `mlos_session=${userB.token}`;

    // Sin X-Requested-With -> 403
    expect(
      (
        await request.post(`${APP}/api/v1/habits`, {
          headers: { Cookie: cookieA, Origin: APP, "Content-Type": "application/json" },
          data: { name: "Bloqueado" },
        })
      ).status(),
    ).toBe(403);

    // Zod .strict() -> 400
    expect(
      (
        await request.post(`${APP}/api/v1/habits`, {
          headers: {
            Cookie: cookieA,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { name: "Extra", extra: 1 },
        })
      ).status(),
    ).toBe(400);

    // categoryId ajeno -> 404 (D-022)
    expect(
      (
        await request.post(`${APP}/api/v1/habits`, {
          headers: {
            Cookie: cookieA,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { name: "Cruzado", categoryId: categoryBId },
        })
      ).status(),
    ).toBe(404);

    // Crear hábito con User A y verificar Cache-Control: no-store
    const createdRes = await request.post(`${APP}/api/v1/habits`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: { name: "Privado A", frequency: { kind: "daily" } },
    });
    expect(createdRes.status()).toBe(201);
    expect(createdRes.headers()["cache-control"]).toContain("no-store");
    const { habit } = (await createdRes.json()) as { habit: { id: string } };

    // D-022: User B -> 404 en GET, PATCH, DELETE y POST /logs
    expect(
      (
        await request.get(`${APP}/api/v1/habits/${habit.id}`, { headers: { Cookie: cookieB } })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.patch(`${APP}/api/v1/habits/${habit.id}`, {
          headers: {
            Cookie: cookieB,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { name: "Hack" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.post(`${APP}/api/v1/habits/${habit.id}/logs`, {
          headers: {
            Cookie: cookieB,
            Origin: APP,
            "Content-Type": "application/json",
            "X-Requested-With": "myos",
          },
          data: { date: "2026-12-31", value: 1 },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.delete(`${APP}/api/v1/habits/${habit.id}`, {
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
        await request.delete(`${APP}/api/v1/habits/${habit.id}`, {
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
