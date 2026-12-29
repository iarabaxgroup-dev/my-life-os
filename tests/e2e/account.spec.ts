import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { hashPassword } from "../../src/server/auth/password";
import { newPrisma } from "../helpers/e2e-shell-seed";

const APP = `http://127.0.0.1:${process.env.E2E_APP_PORT || 3100}`;
const INITIAL_PASSWORD = "clave inicial cuenta e2e";
const UPDATED_PASSWORD = "clave cambiada cuenta e2e";

const createdUserIds: string[] = [];
let userA: { userId: string; email: string } | null = null;
let userB: { userId: string; email: string } | null = null;

test.beforeAll(async () => {
  const prisma = newPrisma();
  try {
    const ts = Date.now();
    const hash = await hashPassword(INITIAL_PASSWORD);
    for (const key of ["a", "b"] as const) {
      const email = `account-e2e-${key}-${ts}@ejemplo.com`;
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: hash,
          passwordNormalization: "nfc",
          displayName: `Usuario ${key.toUpperCase()}`,
          instanceRole: "admin",
        },
      });
      await prisma.space.create({
        data: {
          name: `Espacio ${key.toUpperCase()}`,
          type: "personal",
          ownerId: user.id,
          members: { create: { userId: user.id, role: "owner" } },
        },
      });
      createdUserIds.push(user.id);
      if (key === "a") userA = { userId: user.id, email };
      else userB = { userId: user.id, email };
    }
  } finally {
    await prisma.$disconnect();
  }
});

test.afterAll(async () => {
  if (createdUserIds.length === 0) return;
  const prisma = newPrisma();
  try {
    await prisma.space.deleteMany({ where: { ownerId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  } finally {
    await prisma.$disconnect();
  }
});

test("F1-08 perfil, cambio de contraseña con rotación, sesiones activas, anti-IDOR, no-JS POST y axe WCAG A/AA", async ({
  browser,
}) => {
  expect(userA).not.toBeNull();
  expect(userB).not.toBeNull();
  const a = userA!;
  const b = userB!;

  const ctxA1 = await browser.newContext();
  const ctxA2 = await browser.newContext();
  const ctxB = await browser.newContext();
  try {
    const pageA1 = await ctxA1.newPage();
    const pageA2 = await ctxA2.newPage();
    const pageB = await ctxB.newPage();

    // Login de A en dos navegadores y de B en uno
    for (const [p, acc] of [
      [pageA1, a],
      [pageA2, a],
      [pageB, b],
    ] as const) {
      await p.goto("/login");
      await p.getByLabel("Correo").fill(acc.email);
      await p.getByLabel("Contraseña").fill(INITIAL_PASSWORD);
      await p.getByRole("button", { name: "Entrar" }).click();
      await p.waitForURL("**/inicio");
    }

    const oldCookieA1 = (await ctxA1.cookies(APP)).find((c) => c.name === "mlos_session")?.value;
    expect(oldCookieA1).toBeTruthy();

    // 1) Ir a /configuracion y verificar axe WCAG A/AA
    await pageA1.goto("/configuracion");
    const axe = await new AxeBuilder({ page: pageA1 }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations).toEqual([]);

    // 2) Perfil: actualizar displayName con HTML literal (renderizado como texto plano sin XSS)
    const xssName = 'Ana <img src=x onerror="window.__xss=1">';
    const [patchRes] = await Promise.all([
      pageA1.waitForResponse(
        (r) => r.url().endsWith("/api/v1/auth/me") && r.request().method() === "PATCH",
      ),
      (async () => {
        await pageA1.getByLabel("Nombre visible").fill(xssName);
        await pageA1.getByRole("button", { name: "Guardar nombre" }).click();
      })(),
    ]);
    expect(patchRes.status()).toBe(200);
    expect(patchRes.headers()["cache-control"]).toContain("no-store");
    await expect(pageA1.getByText("Perfil actualizado.")).toBeVisible();
    await pageA1.reload();
    await expect(pageA1.getByLabel("Nombre visible")).toHaveValue(xssName);
    expect(
      await pageA1.evaluate(() => (window as unknown as { __xss?: number }).__xss),
    ).toBeUndefined();

    // Guardias D-036 y OBS-1 en /api/v1/auth/me
    const badOrigin = await pageA1.request.patch(`${APP}/api/v1/auth/me`, {
      headers: {
        "content-type": "application/json",
        "x-requested-with": "myos",
        origin: "https://evil.example",
      },
      data: { displayName: "Malo" },
    });
    expect(badOrigin.status()).toBe(403);

    const tooLarge = await pageA1.request.patch(`${APP}/api/v1/auth/me`, {
      headers: {
        "content-type": "application/json",
        "x-requested-with": "myos",
        origin: APP,
      },
      data: JSON.stringify({ displayName: "a".repeat(20_000) }),
    });
    expect(tooLarge.status()).toBe(413);

    // 3) Anti-IDOR en sesiones: A no puede revocar una sesión de B (404)
    const bSessionsRes = await pageB.request.get(`${APP}/api/v1/auth/sessions`);
    expect(bSessionsRes.status()).toBe(200);
    expect(bSessionsRes.headers()["cache-control"]).toContain("no-store");
    const bSessionsJson = (await bSessionsRes.json()) as { sessions: { id: string }[] };
    const bSessionId = bSessionsJson.sessions[0]!.id;

    const idorRes = await pageA1.request.delete(`${APP}/api/v1/auth/sessions/${bSessionId}`, {
      headers: {
        "content-type": "application/json",
        "x-requested-with": "myos",
        origin: APP,
      },
      data: {},
    });
    expect(idorRes.status()).toBe(404);

    // 4) Cambio de contraseña en A1: rota cookie de A1 y revoca A2 y el token previo de A1
    const pwForm = pageA1.getByTestId("password-change-form");
    const [pwRes] = await Promise.all([
      pageA1.waitForResponse((r) => r.url().endsWith("/api/v1/auth/password")),
      (async () => {
        await pwForm.getByLabel("Contraseña actual").fill(INITIAL_PASSWORD);
        await pwForm.getByLabel("Nueva contraseña").fill(UPDATED_PASSWORD);
        await pwForm.getByRole("button", { name: "Cambiar contraseña" }).click();
      })(),
    ]);
    expect(pwRes.status()).toBe(200);
    expect(pwRes.headers()["cache-control"]).toContain("no-store");

    const rotatedCookieA1 = (await ctxA1.cookies(APP)).find(
      (c) => c.name === "mlos_session",
    )?.value;
    expect(rotatedCookieA1).toBeTruthy();
    expect(rotatedCookieA1).not.toBe(oldCookieA1);

    // Token previo de A1 muerto al instante
    const oldTokenCheck = await pageA1.request.get(`${APP}/api/v1/auth/me`, {
      headers: { cookie: `mlos_session=${oldCookieA1}` },
    });
    expect(oldTokenCheck.status()).toBe(401);

    // Sesión A2 muerta al instante
    const a2Check = await pageA2.request.get(`${APP}/api/v1/auth/me`);
    expect(a2Check.status()).toBe(401);

    // 5) Cerrar todas las sesiones desde A1 limpia cookie y revoca acceso
    const [revokeAllRes] = await Promise.all([
      pageA1.waitForResponse(
        (r) => r.url().endsWith("/api/v1/auth/sessions") && r.request().method() === "DELETE",
      ),
      pageA1.getByRole("button", { name: "Cerrar todas las sesiones" }).click(),
    ]);
    expect(revokeAllRes.status()).toBe(200);
    expect(await revokeAllRes.headerValue("set-cookie")).toContain("Max-Age=0");
    expect((await ctxA1.cookies(APP)).find((c) => c.name === "mlos_session")).toBeUndefined();
    await pageA1.waitForURL("**/login");

    const afterAllCheck = await pageA1.request.get(`${APP}/api/v1/auth/me`, {
      headers: { cookie: `mlos_session=${rotatedCookieA1}` },
    });
    expect(afterAllCheck.status()).toBe(401);
  } finally {
    await ctxA1.close();
    await ctxA2.close();
    await ctxB.close();
  }
});

test("sin JS el formulario de cambio de contraseña en /configuracion envía POST sin fugas en URL", async ({
  browser,
}) => {
  expect(userB).not.toBeNull();
  const b = userB!;

  // Primero autenticamos con JS para obtener cookie válida
  const loginCtx = await browser.newContext();
  let sessionCookie = "";
  try {
    const p = await loginCtx.newPage();
    await p.goto("/login");
    await p.getByLabel("Correo").fill(b.email);
    await p.getByLabel("Contraseña").fill(INITIAL_PASSWORD);
    await p.getByRole("button", { name: "Entrar" }).click();
    await p.waitForURL("**/inicio");
    sessionCookie =
      (await loginCtx.cookies(APP)).find((c) => c.name === "mlos_session")?.value ?? "";
  } finally {
    await loginCtx.close();
  }
  expect(sessionCookie).not.toBe("");

  const noJsCtx = await browser.newContext({ javaScriptEnabled: false });
  try {
    await noJsCtx.addCookies([{ name: "mlos_session", value: sessionCookie, url: APP }]);
    const page = await noJsCtx.newPage();
    await page.goto("/configuracion");
    const pwForm = page.getByTestId("password-change-form");
    const secretNew = "clave-no-js-super-secreta";
    await pwForm.getByLabel("Contraseña actual").fill(INITIAL_PASSWORD);
    await pwForm.getByLabel("Nueva contraseña").fill(secretNew);

    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes("/configuracion") && r.isNavigationRequest()),
      page.evaluate(() => {
        const form = document.querySelector(
          '[data-testid="password-change-form"]',
        ) as HTMLFormElement;
        form.submit();
      }),
    ]);
    expect(req.method()).toBe("POST");
    expect(req.url()).not.toContain(INITIAL_PASSWORD);
    expect(req.url()).not.toContain(secretNew);
    expect(req.url()).not.toContain("?");
  } finally {
    await noJsCtx.close();
  }
});
