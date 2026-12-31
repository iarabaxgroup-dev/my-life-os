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
let taskAId: string;
let taskBId: string;

async function signIn(page: Page, acc: SeededAccount) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
}

test.describe("F3-04 Calendario (CalendarEvent con rrule, exdates y vistas Mes/Semana/Día)", () => {
  test.beforeAll(async () => {
    db = newPrisma();
    userA = await seedAccount(db, {
      email: `f304-a-${runTag}@example.test`,
      spaceName: "Espacio F304 A",
    });
    userB = await seedAccount(db, {
      email: `f304-b-${runTag}@example.test`,
      spaceName: "Espacio F304 B",
    });

    const catA = await db.category.create({
      data: { spaceId: userA.spaceId!, module: "calendar", name: "Reuniones", color: "#3b82f6" },
    });
    categoryAId = catA.id;
    const tA = await db.task.create({
      data: { spaceId: userA.spaceId!, title: "Preparar presentación" },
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
      await db.auditLog.deleteMany({ where: { userId: { in: userIds } } });
    }
    if (spaceIds.length > 0) {
      await db.calendarEvent.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.task.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.category.deleteMany({ where: { spaceId: { in: spaceIds } } });
      await db.space.deleteMany({ where: { id: { in: spaceIds } } });
    }
    if (userIds.length > 0) {
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await db?.$disconnect();
  });

  test("crea evento recurrente vinculado a tarea/categoría, cambia vistas Mes/Semana/Día, edita, persiste y pasa WCAG 2.1 AA", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signIn(page, userA);

    await page.goto(`${APP}/organizacion`);
    await expect(page.getByRole("heading", { level: 1, name: "Organización" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    await page.getByRole("tab", { name: /Calendario/i }).click();

    // Crear evento recurrente semanal vinculado a categoría y tarea
    await page.getByLabel("Título del evento").fill("Planificación semanal");
    await page.getByLabel("Descripción del evento (opcional)").fill("Objetivos de la semana");
    await page.getByLabel("Inicio (UTC)").fill("2027-07-05T09:00");
    await page.getByLabel("Fin (UTC)").fill("2027-07-05T10:00");
    await page.getByLabel("Recurrencia").selectOption("FREQ=WEEKLY");
    await page.getByLabel("Zona horaria").selectOption("Europe/Madrid");
    await page.getByLabel("Categoría del evento (opcional)").selectOption(categoryAId);
    await page.getByLabel("Tarea vinculada (opcional)").selectOption(taskAId);

    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/v1/calendar/events") && r.request().method() === "POST" && r.ok(),
      ),
      page.getByRole("button", { name: "Crear evento" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Planificación semanal" })).toBeVisible();

    // Cambiar entre vistas Mes -> Semana -> Día -> Mes y navegar fechas
    await page.getByRole("button", { name: "Semana", exact: true }).click();
    await expect(page.getByRole("button", { name: "Semana", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "Día", exact: true }).click();
    await expect(page.getByText(/Agenda del /)).toBeVisible();
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await page.getByRole("button", { name: "Mes", exact: true }).click();

    // Editar título
    await page.getByRole("button", { name: "Editar evento Planificación semanal" }).click();
    await page.getByLabel("Editar título del evento").fill("Planificación semanal equipo");
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/v1/calendar/events/") &&
          r.request().method() === "PATCH" &&
          r.ok(),
      ),
      page.getByRole("button", { name: "Guardar evento" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Planificación semanal equipo" })).toBeVisible();

    // Persistencia tras recarga
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: /Calendario/i }).click();
    await expect(page.locator("li p", { hasText: "Planificación semanal equipo" })).toBeVisible();

    // WCAG 2.0 + 2.1 A/AA en la pestaña Calendario
    const a11y = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(a11y.violations).toEqual([]);

    // Borrar evento
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes("/api/v1/calendar/events/") &&
          r.request().method() === "DELETE" &&
          r.ok(),
      ),
      page.getByRole("button", { name: "Borrar evento Planificación semanal equipo" }).click(),
    ]);
    await expect(page.locator("li p", { hasText: "Planificación semanal equipo" })).toBeHidden();
  });

  test("seguridad API /api/v1/calendar/events: CSRF D-036 (403), Zod .strict() (400), rango rrule+exdates, D-022 (404) y no-store", async ({
    request,
  }) => {
    const cookieA = `mlos_session=${userA.token}`;
    const cookieB = `mlos_session=${userB.token}`;

    // D-036 sin X-Requested-With -> 403
    const csrfRes = await request.post(`${APP}/api/v1/calendar/events`, {
      headers: { Cookie: cookieA, Origin: APP, "Content-Type": "application/json" },
      data: {
        title: "Bloqueado",
        startAt: "2027-07-05T09:00:00.000Z",
        endAt: "2027-07-05T10:00:00.000Z",
      },
    });
    expect(csrfRes.status()).toBe(403);

    // Zod .strict() -> 400
    const strictRes = await request.post(`${APP}/api/v1/calendar/events`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: {
        title: "Extra",
        startAt: "2027-07-05T09:00:00.000Z",
        endAt: "2027-07-05T10:00:00.000Z",
        extra: "nope",
      },
    });
    expect(strictRes.status()).toBe(400);

    // D-022: taskId de User B -> 404
    const crossTaskRes = await request.post(`${APP}/api/v1/calendar/events`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: {
        title: "Cruzado",
        startAt: "2027-07-05T09:00:00.000Z",
        endAt: "2027-07-05T10:00:00.000Z",
        taskId: taskBId,
      },
    });
    expect(crossTaskRes.status()).toBe(404);

    // Crear evento recurrente con exdate y verificar expansión por rango + no-store
    const createdRes = await request.post(`${APP}/api/v1/calendar/events`, {
      headers: {
        Cookie: cookieA,
        Origin: APP,
        "Content-Type": "application/json",
        "X-Requested-With": "myos",
      },
      data: {
        title: "Diario A",
        startAt: "2027-07-05T09:00:00.000Z",
        endAt: "2027-07-05T09:30:00.000Z",
        rrule: "FREQ=DAILY;COUNT=4",
        exdates: ["2027-07-06T09:00:00.000Z"],
        timezone: "Europe/Madrid",
      },
    });
    expect(createdRes.status()).toBe(201);
    expect(createdRes.headers()["cache-control"]).toContain("no-store");
    const { event } = (await createdRes.json()) as { event: { id: string } };

    const rangeRes = await request.get(
      `${APP}/api/v1/calendar/events?from=2027-07-01T00:00:00.000Z&to=2027-07-31T23:59:59.999Z`,
      { headers: { Cookie: cookieA } },
    );
    expect(rangeRes.status()).toBe(200);
    expect(rangeRes.headers()["cache-control"]).toContain("no-store");
    const rangeBody = (await rangeRes.json()) as {
      occurrences: Array<{ occurrenceStartAt: string }>;
    };
    expect(rangeBody.occurrences).toHaveLength(3);

    // D-022: User B -> 404 en GET/PATCH/DELETE
    expect(
      (
        await request.get(`${APP}/api/v1/calendar/events/${event.id}`, {
          headers: { Cookie: cookieB },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.patch(`${APP}/api/v1/calendar/events/${event.id}`, {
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
        await request.delete(`${APP}/api/v1/calendar/events/${event.id}`, {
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
        await request.delete(`${APP}/api/v1/calendar/events/${event.id}`, {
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
