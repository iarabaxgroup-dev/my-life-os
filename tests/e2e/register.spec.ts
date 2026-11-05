import AxeBuilder from "@axe-core/playwright";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";

// Lo escribe scripts/e2e-server.mts al ver la línea SETUP_TOKEN en el stdout del servidor.
const TOKEN_FILE = path.join(tmpdir(), "mylifeos-e2e-setup-token-3100");
async function setupToken(): Promise<string> {
  // Ruta fija construida en este archivo, no entrada de usuarios.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  await expect.poll(() => existsSync(TOKEN_FILE), { timeout: 30_000 }).toBe(true);
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return readFileSync(TOKEN_FILE, "utf8").trim();
}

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

  test("sin código o con código incorrecto → 403 genérico", async ({ page, request }) => {
    const r = await request.post("/api/v1/auth/register", {
      headers,
      data: { email: "x@example.test", password: PW, displayName: "X", setupToken: "fake-wrong" },
    });
    expect(r.status()).toBe(403);
    await page.goto("/register");
    await page.getByLabel("Nombre").fill("Nacho");
    await page.getByLabel("Correo").fill("nacho@example.test");
    await page.getByLabel("Contraseña").fill(PW);
    await page.getByLabel("Código de instalación").fill("fake-wrong");
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("Necesitas una invitación");
  });

  test("el primer usuario se registra desde la página", async ({ page }) => {
    const token = await setupToken();
    await page.goto("/register");
    await page.getByLabel("Código de instalación").fill(token);
    await page.getByLabel("Nombre").fill("Nacho");
    await page.getByLabel("Correo").fill("  Nacho@Example.TEST ");
    await page.getByLabel("Contraseña").fill(PW);
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page.getByRole("heading", { name: "Cuenta creada" })).toBeVisible();
    await expect(page.getByText("Hola, Nacho.")).toBeVisible();
  });

  test("se puede entrar, salir y volver a entrar", async ({ page }) => {
    await page.goto("/login");
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations).toEqual([]);
    await page.getByLabel("Correo").fill("nacho@example.test");
    await page.getByLabel("Contraseña").fill(PW);
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(page.getByText("Hola, Nacho.")).toBeVisible();
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page.getByRole("link", { name: "Iniciar sesión" })).toBeVisible();
    await page.getByRole("link", { name: "Iniciar sesión" }).click();
    await page.getByLabel("Correo").fill("nacho@example.test");
    await page.getByLabel("Contraseña").fill("clave-que-no-es-0199");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    const alert = page.locator("form").getByRole("alert");
    await expect(alert).toContainText("no son correctos");
    await expect(alert).not.toContainText("clave-que-no-es-0199");
  });

  test("un segundo registro sin invitación da 403 (API y página)", async ({ page, request }) => {
    const r = await request.post("/api/v1/auth/register", {
      headers,
      data: {
        email: "otro@example.test",
        password: PW,
        displayName: "Otro",
        setupToken: await setupToken(),
      },
    });
    expect(r.status()).toBe(403);
    expect(await r.text()).not.toContain(PW);

    // QA-28-6: con el registro cerrado la página ya no muestra el formulario.
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "Registro cerrado" })).toBeVisible();
    await expect(page.getByLabel("Contraseña")).toHaveCount(0);
  });

  test("sin cabeceras anti-CSRF → 403", async ({ request }) => {
    const r = await request.post("/api/v1/auth/register", {
      data: { email: "x@example.test", password: PW, displayName: "X" },
    });
    expect(r.status()).toBe(403);
  });
});
