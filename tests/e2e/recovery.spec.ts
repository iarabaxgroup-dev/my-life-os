import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { hashPassword } from "../../src/server/auth/password";
import { newPrisma } from "../helpers/e2e-shell-seed";

const APP = `http://127.0.0.1:${process.env.E2E_APP_PORT || 3100}`;
const INITIAL_PASSWORD = "clave-e2e-recovery-123";
const NEW_PASSWORD = "clave-e2e-recovery-nueva-456";

let seeded: { userId: string; email: string } | null = null;

test.beforeAll(async () => {
  const prisma = newPrisma();
  try {
    const email = `recovery-e2e-${Date.now()}@ejemplo.com`;
    const passwordHash = await hashPassword(INITIAL_PASSWORD);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        passwordNormalization: "nfc",
        displayName: "Recovery E2E",
        instanceRole: "admin",
      },
    });
    await prisma.space.create({
      data: {
        name: "Espacio Recovery",
        type: "personal",
        ownerId: user.id,
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    seeded = { userId: user.id, email };
  } finally {
    await prisma.$disconnect();
  }
});

test.afterAll(async () => {
  if (!seeded) return;
  const prisma = newPrisma();
  try {
    await prisma.space.deleteMany({ where: { ownerId: seeded.userId } });
    await prisma.user.deleteMany({ where: { id: seeded.userId } });
  } finally {
    await prisma.$disconnect();
  }
});

test("/recuperar devuelve Cache-Control: no-store, CSP válido, sin errores ni fallos axe", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });

  const res = await page.goto("/recuperar");
  expect(res?.status()).toBe(200);
  expect(res?.headers()["cache-control"]).toContain("no-store");
  expect(res?.headers()["content-security-policy"]).toContain("nonce-");

  await expect(page.getByRole("heading", { name: "Recuperar acceso" })).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations).toEqual([]);
  expect(errors).toEqual([]);
});

test("sin JS /recuperar envía POST sin filtrar código ni contraseña en la URL", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    await page.goto("/recuperar");
    const secretCode = "AAAAA-BBBBB-CCCCC-DDDDD";
    const secretPass = "clave-no-js-super-secreta";
    await page.getByLabel("Correo").fill("nojs@ejemplo.com");
    await page.getByLabel("Código de recuperación").fill(secretCode);
    await page.getByLabel("Nueva contraseña").fill(secretPass);

    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes("/recuperar") && r.isNavigationRequest()),
      page.evaluate(() => {
        const form = document.querySelector("form") as HTMLFormElement;
        form.submit();
      }),
    ]);
    expect(req.method()).toBe("POST");
    expect(req.url()).not.toContain(secretCode);
    expect(req.url()).not.toContain(secretPass);
    expect(req.url()).not.toContain("?");
  } finally {
    await context.close();
  }
});

test("flujo completo: generar códigos en /configuracion (no-store, exposición única), recuperar en /recuperar, revocar sesión previa y bloquear reuso", async ({
  browser,
}) => {
  expect(seeded).not.toBeNull();
  const account = seeded!;

  // 1) Sesión previa autenticada
  const ctxA = await browser.newContext();
  const pageA = await ctxA.newPage();
  try {
    await pageA.goto("/login");
    await expect(pageA.getByRole("link", { name: /Recuperar acceso/i })).toBeVisible();
    await pageA.getByLabel("Correo").fill(account.email);
    await pageA.getByLabel("Contraseña").fill(INITIAL_PASSWORD);
    await pageA.getByRole("button", { name: "Entrar" }).click();
    await pageA.waitForURL("**/inicio");

    // 2) Generar 10 códigos en /configuracion y verificar Cache-Control: no-store
    await pageA.goto("/configuracion");
    await expect(pageA.getByRole("heading", { name: "Códigos de recuperación" })).toBeVisible();
    const [codesRes] = await Promise.all([
      pageA.waitForResponse((r) => r.url().endsWith("/api/v1/auth/recovery-codes")),
      (async () => {
        await pageA
          .locator("form", { hasText: /Generar códigos/i })
          .getByLabel("Contraseña actual")
          .fill(INITIAL_PASSWORD);
        await pageA.getByRole("button", { name: /Generar códigos/i }).click();
      })(),
    ]);
    expect(codesRes.status()).toBe(201);
    expect(codesRes.headers()["cache-control"]).toContain("no-store");

    const codeItems = await pageA
      .getByTestId("recovery-codes-list")
      .locator("li")
      .allTextContents();
    expect(codeItems).toHaveLength(10);
    const chosenCode = codeItems[0]!;

    // 3) Al recargar /configuracion los códigos NO se re-exponen en SSR/HTML
    await pageA.reload();
    await expect(pageA.getByText(/Tienes 10 códigos de recuperación sin usar/)).toBeVisible();
    const reloadedHtml = await pageA.content();
    expect(reloadedHtml).not.toContain(chosenCode);

    // 4) Verificar guardas D-036 (Origin ajeno -> 403) y OBS-1 (>16 KB -> 413) en /api/v1/auth/recover
    const foreignOriginRes = await pageA.request.post(`${APP}/api/v1/auth/recover`, {
      headers: {
        "content-type": "application/json",
        "x-requested-with": "myos",
        origin: "https://evil.example",
      },
      data: { email: account.email, recoveryCode: chosenCode, newPassword: NEW_PASSWORD },
    });
    expect(foreignOriginRes.status()).toBe(403);

    const oversizedRes = await pageA.request.post(`${APP}/api/v1/auth/recover`, {
      headers: {
        "content-type": "application/json",
        "x-requested-with": "myos",
        origin: APP,
      },
      data: JSON.stringify({
        email: account.email,
        recoveryCode: chosenCode,
        newPassword: "a".repeat(20_000),
      }),
    });
    expect(oversizedRes.status()).toBe(413);

    // 5) En un contexto limpio, usar el código en /recuperar (en minúsculas y con espacios)
    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    try {
      await pageB.goto("/recuperar");
      await pageB.getByLabel("Correo").fill(account.email);
      await pageB
        .getByLabel("Código de recuperación")
        .fill(chosenCode.toLowerCase().replaceAll("-", " "));
      await pageB.getByLabel("Nueva contraseña").fill(NEW_PASSWORD);
      await pageB.getByRole("button", { name: "Restablecer contraseña" }).click();
      await expect(pageB.getByRole("heading", { name: "Contraseña restablecida" })).toBeVisible();

      // 6) La sesión previa en ctxA murió al instante
      await pageA.goto("/inicio");
      await pageA.waitForURL("**/login");

      // 7) Entrar con la nueva contraseña en ctxB y verificar que quedan 9 códigos
      await pageB.getByRole("link", { name: "Ir a iniciar sesión" }).click();
      await pageB.waitForURL("**/login");
      await pageB.getByLabel("Correo").fill(account.email);
      await pageB.getByLabel("Contraseña").fill(NEW_PASSWORD);
      await pageB.getByRole("button", { name: "Entrar" }).click();
      await pageB.waitForURL("**/inicio");
      await pageB.goto("/configuracion");
      await expect(pageB.getByText(/Tienes 9 códigos de recuperación sin usar/)).toBeVisible();

      // 8) Reintentar el mismo código devuelve 401 genérico
      const reuseRes = await pageB.request.post(`${APP}/api/v1/auth/recover`, {
        headers: {
          "content-type": "application/json",
          "x-requested-with": "myos",
          origin: APP,
        },
        data: {
          email: account.email,
          recoveryCode: chosenCode,
          newPassword: "otra clave de prueba tres",
        },
      });
      expect(reuseRes.status()).toBe(401);
    } finally {
      await ctxB.close();
    }
  } finally {
    await ctxA.close();
  }
});
