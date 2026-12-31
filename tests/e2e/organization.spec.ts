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

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.describe("F3-01 Organización (Proyectos, Categorías y Etiquetas)", () => {
  test.beforeAll(async () => {
    db = newPrisma();
    userA = await seedAccount(db, {
      email: `f301-a-${runTag}@example.test`,
      spaceName: "Espacio F301 A",
    });
    userB = await seedAccount(db, {
      email: `f301-b-${runTag}@example.test`,
      spaceName: "Espacio F301 B",
    });
  });

  test.afterAll(async () => {
    const userIds = [userA?.userId, userB?.userId].filter(Boolean) as string[];
    const spaceIds = [userA?.spaceId, userB?.spaceId].filter(Boolean) as string[];
    if (userIds.length > 0) {
      await db.auditLog.deleteMany({ where: { userId: { in: userIds } } });
    }
    if (spaceIds.length > 0) {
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

  test("gestiona proyectos, categorías y etiquetas en /organizacion con persistencia y 0 violaciones WCAG 2.1 AA", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signIn(page, userA);

    await page.goto(`${APP}/mas`);
    await page.getByRole("link", { name: /Organización/i }).click();
    await expect(page).toHaveURL(/\/organizacion$/);
    await expect(page.getByRole("heading", { level: 1, name: "Organización" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    // 1. Proyecto
    await page.getByLabel("Nombre del proyecto").fill("Reforma estudio");
    await page.getByLabel("Descripción (opcional)").fill("Pintura e iluminación");
    await page.getByLabel("Fecha límite (opcional)").fill("2027-06-30");
    await page.getByRole("button", { name: "Crear proyecto" }).click();
    await expect(page.getByText("Reforma estudio", { exact: true })).toBeVisible();

    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/api/v1/projects/") && r.request().method() === "PATCH" && r.ok(),
      ),
      page.getByLabel("Estado de Reforma estudio").selectOption("completed"),
    ]);

    // 2. Categoría
    await page.getByRole("tab", { name: /Categorías/i }).click();
    await page.getByLabel("Nombre de la categoría").fill("Hogar");
    await page.getByLabel("Módulo").selectOption("tasks");
    await page.getByRole("button", { name: "Crear categoría" }).click();
    await expect(page.getByText("Hogar")).toBeVisible();

    // 3. Etiqueta
    await page.getByRole("tab", { name: /Etiquetas/i }).click();
    await page.getByLabel("Nombre de la etiqueta").fill("prioritario");
    await page.getByRole("button", { name: "Crear etiqueta" }).click();
    await expect(page.getByText("#prioritario")).toBeVisible();

    // Recarga: todo persiste
    await page.reload();
    await expect(page.getByText("Reforma estudio", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Estado de Reforma estudio")).toHaveValue("completed");

    // WCAG 2.0 + 2.1 A/AA en las tres pestañas
    for (const tabName of [/Proyectos/i, /Categorías/i, /Etiquetas/i]) {
      await page.getByRole("tab", { name: tabName }).click();
      const a11y = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
      expect(a11y.violations).toEqual([]);
    }

    // Borrar etiqueta, categoría y proyecto
    await page.getByRole("button", { name: "Borrar etiqueta prioritario" }).click();
    await expect(page.getByText("#prioritario")).toBeHidden();

    await page.getByRole("tab", { name: /Categorías/i }).click();
    await page.getByRole("button", { name: "Borrar categoría Hogar" }).click();
    await expect(page.getByText("Hogar")).toBeHidden();

    await page.getByRole("tab", { name: /Proyectos/i }).click();
    await page.getByRole("button", { name: "Borrar proyecto Reforma estudio" }).click();
    await expect(page.getByText("Reforma estudio", { exact: true })).toBeHidden();
  });

  test("aplica CSRF D-036 (403), Zod .strict() (400), aislamiento D-022 (404) y Cache-Control: no-store", async ({
    request,
  }) => {
    const cookieA = `mlos_session=${userA.token}`;
    const cookieB = `mlos_session=${userB.token}`;

    const csrfRes = await request.post(`${APP}/api/v1/tags`, {
      headers: {
        Cookie: cookieA,
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      data: { name: "bloqueada" },
    });
    expect(csrfRes.status()).toBe(403);

    const strictRes = await request.post(`${APP}/api/v1/projects`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: { name: "Ok", extraField: "no" },
    });
    expect(strictRes.status()).toBe(400);

    const createdRes = await request.post(`${APP}/api/v1/projects`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: { name: "Privado A" },
    });
    expect(createdRes.status()).toBe(201);
    expect(createdRes.headers()["cache-control"]).toContain("no-store");
    const { project } = (await createdRes.json()) as { project: { id: string } };

    const foreignPatch = await request.patch(`${APP}/api/v1/projects/${project.id}`, {
      headers: {
        Cookie: cookieB,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: { status: "archived" },
    });
    expect(foreignPatch.status()).toBe(404);

    const foreignDelete = await request.delete(`${APP}/api/v1/projects/${project.id}`, {
      headers: {
        Cookie: cookieB,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
    });
    expect(foreignDelete.status()).toBe(404);

    const delRes = await request.delete(`${APP}/api/v1/projects/${project.id}`, {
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
