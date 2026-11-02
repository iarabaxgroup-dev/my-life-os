import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const APP = "http://127.0.0.1:3100";
const PW = "fake-e2e-owner-pass-01"; // valor de prueba
const headers = { origin: APP, "x-requested-with": "myos" };

// Una sola BD efímera por ejecución: el orden importa.
test.describe.serial("registro del primer usuario (F1-03)", () => {
  test("entrada no válida → errores por campo, sin eco de la contraseña, axe AA", async ({
    page,
  }) => {
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "Crear cuenta" })).toBeVisible();
    const a = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(a.violations).toEqual([]);
    await page.getByLabel("Nombre").fill("Nacho");
    await page.getByLabel("Correo").fill("no-es-correo");
    await page.getByLabel("Contraseña").fill("fake-corta");
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("no válidos");
    await expect(page.getByText("El correo no es válido")).toBeVisible();
    await expect(page.getByText("al menos 12 caracteres")).toBeVisible();
    expect(await page.content()).not.toContain('fake-corta"<');
  });

  test("el primer usuario se registra desde la página", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Nombre").fill("Nacho");
    await page.getByLabel("Correo").fill("  Nacho@Example.TEST ");
    await page.getByLabel("Contraseña").fill(PW);
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page.getByRole("heading", { name: "Cuenta creada" })).toBeVisible();
    await expect(page.getByText("Hola, Nacho.")).toBeVisible();
  });

  test("un segundo registro sin invitación da 403 (API y página)", async ({ page, request }) => {
    const r = await request.post("/api/v1/auth/register", {
      headers,
      data: { email: "otro@example.test", password: PW, displayName: "Otro" },
    });
    expect(r.status()).toBe(403);
    expect(await r.text()).not.toContain(PW);

    await page.goto("/register");
    await page.getByLabel("Nombre").fill("Otro");
    await page.getByLabel("Correo").fill("otro@example.test");
    await page.getByLabel("Contraseña").fill(PW);
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("Necesitas una invitación");
  });

  test("sin cabeceras anti-CSRF → 403", async ({ request }) => {
    const r = await request.post("/api/v1/auth/register", {
      data: { email: "x@example.test", password: PW, displayName: "X" },
    });
    expect(r.status()).toBe(403);
  });
});
