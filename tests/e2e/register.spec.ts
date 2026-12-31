import AxeBuilder from "@axe-core/playwright";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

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
const BREACHED = "fake-breached-pass-01"; // el doble local de e2e-server la marca; no sale a la red
const headers = { origin: APP, "x-requested-with": "myos" };

// El éxito (llegar a /inicio, F1-11) sigue en 5 s. Un fallo no se reintenta.
test.describe.configure({ retries: 0 });

/** El botón existe antes de hidratar; se reintenta el click solo si sigue habilitado (sin chocar con «Cerrando…»). */
async function cerrarSesion(page: Page) {
  await expect(async () => {
    const logoutBtn = page.getByRole("button", { name: "Cerrar sesión" });
    if ((await logoutBtn.isVisible()) && (await logoutBtn.isEnabled())) {
      await logoutBtn.click();
    }
    await expect(page).toHaveURL(/\/login$/, { timeout: 5_000 });
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 20_000 });
}

// Una sola BD efímera por ejecución: el orden importa.
test.describe.serial("registro, login y logout (F1-03 y F1-04)", () => {
  test("login vacío: formulario y axe AA", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    const a = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(a.violations).toEqual([]);
  });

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

  test("una contraseña que el doble local marca como filtrada no crea la cuenta", async ({
    request,
  }) => {
    const r = await request.post("/api/v1/auth/register", {
      headers,
      data: {
        email: "filtrada@example.test",
        password: BREACHED,
        displayName: "Filtrada",
        setupToken: await setupToken(),
      },
    });
    expect(r.status()).toBe(400);
    const text = await r.text();
    expect(text).toContain("otra contraseña");
    expect(text).not.toContain(BREACHED);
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
    await expect(page.getByText("ya has iniciado sesión")).toBeVisible();
    // F1-11: la sesión ya creada sigue a /inicio, y el shell muestra el Space guardado.
    const ir = page.getByRole("link", { name: "Ir a Inicio" });
    await expect(ir).toHaveAttribute("href", "/inicio");
    await ir.click();
    await expect(page).toHaveURL(/\/inicio$/);
    await expect(page.getByRole("heading", { level: 1, name: "Inicio" })).toBeVisible();
    await expect(page.locator("[data-space-name]")).toHaveText("Personal");
    await page.goto("/login");
    await expect(page).toHaveURL(/\/inicio$/);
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
    await expect(page.getByRole("link", { name: "Iniciar sesión" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  test("sin cabeceras anti-CSRF → 403", async ({ request }) => {
    const r = await request.post("/api/v1/auth/register", {
      data: { email: "x@example.test", password: PW, displayName: "X" },
    });
    expect(r.status()).toBe(403);
  });

  test("login incorrecto es genérico; el correcto abre sesión y el logout la cierra", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel("Correo").fill("nobody-xyz@example.test");
    await page.getByLabel("Contraseña").fill(PW);
    await page.getByRole("button", { name: "Entrar" }).click();
    const formAlert = page.locator("form").getByRole("alert");
    await expect(formAlert).toContainText("Credenciales no válidas", { timeout: 20_000 });

    await page.getByLabel("Correo").fill("nacho@example.test");
    await page.getByLabel("Contraseña").fill(`${PW}-no`);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(formAlert).toContainText("Credenciales no válidas");
    expect(await page.content()).not.toContain(`${PW}-no`);

    await page.getByLabel("Contraseña").fill(PW);
    const first = page.waitForResponse(
      (r) => r.url().includes("/api/v1/auth/login") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Entrar" }).click();
    const loginRes = await first;
    expect(loginRes.status()).toBe(200);
    // F1-11: un login con éxito termina siempre en /inicio.
    await expect(page).toHaveURL(/\/inicio$/);
    await expect(page.getByRole("heading", { level: 1, name: "Inicio" })).toBeVisible();
    expect(await page.content()).not.toContain(PW);
    await page.goto("/cuenta");
    await expect(page).toHaveURL(/\/cuenta$/);
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toHaveCount(0);
    await expect(page.getByText("nacho@example.test")).toHaveCount(0);
    await expect(page.getByText("No encontrado")).toBeVisible();
    await page.goto("/login");
    await expect(page).toHaveURL(/\/inicio$/);
    // Chromium no muestra Set-Cookie al test; la cookie que guarda sí trae los atributos.
    const stored = (await page.context().cookies()).find((c) => c.name === "mlos_session");
    expect(stored?.httpOnly).toBe(true);
    expect(stored?.sameSite).toBe("Lax");
    expect(stored?.secure).toBe(false);
    expect(stored?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const tokenA = stored?.value ?? "";

    await cerrarSesion(page);

    await page.getByLabel("Correo").fill("nacho@example.test");
    await page.getByLabel("Contraseña").fill(PW);
    // Tras location.assign el HTML ya muestra el botón, pero el POST solo existe
    // cuando está habilitado. La cabecera sigue teniendo el timeout por defecto (5 s).
    const entrar = page.getByRole("button", { name: "Entrar" });
    await expect(entrar).toBeEnabled();
    await entrar.click();
    await expect(page).toHaveURL(/\/inicio$/);
    await expect(page.getByRole("heading", { level: 1, name: "Inicio" })).toBeVisible();
    const tokenB =
      (await page.context().cookies()).find((c) => c.name === "mlos_session")?.value ?? "";
    expect(tokenB).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenB).not.toBe(tokenA);
    await cerrarSesion(page);
    await page.goto("/cuenta");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  });

  test("varios fallos bloquean el login, también con la contraseña buena", async ({ request }) => {
    let blocked = false;
    for (let i = 0; i < 6; i++) {
      const r = await request.post("/api/v1/auth/login", {
        headers,
        data: { email: "nacho@example.test", password: "fake-wrong-pass-01" },
      });
      if (r.status() === 429) blocked = true;
      else expect(r.status()).toBe(401);
      expect(await r.text()).not.toContain("fake-wrong-pass-01");
    }
    expect(blocked).toBe(true);
    const good = await request.post("/api/v1/auth/login", {
      headers,
      data: { email: "nacho@example.test", password: PW },
    });
    expect(good.status()).toBe(429);
    expect(await good.text()).not.toContain(PW);
  });
});
