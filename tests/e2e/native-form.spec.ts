import { expect, test, type Page, type Request } from "@playwright/test";

// CR-48-6. Chromium real. No se imprime el valor sintético: solo un booleano.
// retries en 0: un fallo no se reintenta ni se esconde.
test.describe.configure({ retries: 0 });

const MARKER = "too-short";
const TOKEN = "tok-marker";

type Hit = { method: string; path: string; leaked: boolean };

function track(page: Page): Hit[] {
  const hits: Hit[] = [];
  const interesting = new Set([
    "/login",
    "/register",
    "/api/v1/auth/login",
    "/api/v1/auth/register",
  ]);
  page.on("request", (req: Request) => {
    const url = req.url();
    let path = "";
    let keys: string[] = [];
    try {
      const parsed = new URL(url);
      path = parsed.pathname;
      keys = [...parsed.searchParams.keys()];
    } catch {
      return;
    }
    if (!interesting.has(path)) return;
    hits.push({
      method: req.method(),
      path,
      leaked:
        keys.includes("password") ||
        keys.includes("setupToken") ||
        url.includes(MARKER) ||
        url.includes(TOKEN),
    });
  });
  return hits;
}

async function fill(page: Page, path: "/login" | "/register") {
  await page.locator('input[name="email"]').fill("probe@example.test");
  await page.locator('input[name="password"]').fill(MARKER);
  if (path === "/register") {
    await page.locator('input[name="displayName"]').fill("Sonda");
    await page.locator('input[name="setupToken"]').fill(TOKEN);
  }
}

function textHasSecret(value: string): boolean {
  return (
    value.includes(MARKER) || value.includes(TOKEN) || /[?&](password|setupToken)=/.test(value)
  );
}

async function locationHasSecret(page: Page): Promise<boolean> {
  if (textHasSecret(page.url())) return true;
  const fromPage = await page
    .evaluate(() =>
      [
        location.href,
        document.referrer,
        ...performance.getEntriesByType("navigation").map((entry) => entry.name),
      ].join("\n"),
    )
    .catch(() => "");
  return textHasSecret(fromPage);
}

async function waitEnabled(page: Page) {
  await expect
    .poll(async () => page.locator('button[type="submit"]').isDisabled(), { timeout: 8_000 })
    .toBe(false);
}

test.describe("el envío nativo no pone secretos en la URL", () => {
  for (const path of ["/login", "/register"] as const) {
    test(`${path}: submit() antes de hidratar es POST y la URL no lleva query`, async ({
      page,
    }) => {
      const hits = track(page);
      await page.route("**/_next/static/**", (route) => route.abort());
      await page.route("**/_next/webpack**", (route) => route.abort());
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await fill(page, path);
      const posted = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === path && res.request().method() === "POST";
      });
      await page.evaluate(() => {
        const form = document.querySelector("form");
        if (!form) throw new Error("sin formulario");
        HTMLFormElement.prototype.submit.call(form);
      });
      const response = await posted;
      const setCookie = response.headers()["set-cookie"] ?? "";
      expect(setCookie.includes("mlos_session")).toBe(false);
      expect(hits.some((hit) => hit.leaked)).toBe(false);
      expect(hits.some((hit) => hit.path === path && hit.method === "POST" && !hit.leaked)).toBe(
        true,
      );
      expect(await locationHasSecret(page)).toBe(false);
    });

    test(`${path}: submit() con el botón ya habilitado sigue sin query`, async ({ page }) => {
      const hits = track(page);
      await page.goto(path);
      await fill(page, path);
      await waitEnabled(page);
      const posted = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === path && res.request().method() === "POST";
      });
      await page.evaluate(() => {
        const form = document.querySelector("form");
        if (!form) throw new Error("sin formulario");
        HTMLFormElement.prototype.submit.call(form);
      });
      const response = await posted;
      expect((response.headers()["set-cookie"] ?? "").includes("mlos_session")).toBe(false);
      expect(hits.some((hit) => hit.leaked)).toBe(false);
      expect(await locationHasSecret(page)).toBe(false);
    });

    test(`${path}: click, Enter y requestSubmit usan la API y no la query`, async ({ page }) => {
      const hits = track(page);
      await page.goto(path);
      await fill(page, path);
      await waitEnabled(page);
      const button = path === "/login" ? "Entrar" : "Crear cuenta";
      await page.getByRole("button", { name: button }).click();
      await expect
        .poll(() => hits.some((hit) => hit.path.startsWith("/api/") && hit.method === "POST"))
        .toBe(true);
      expect(hits.some((hit) => hit.leaked)).toBe(false);

      await page.goto(path);
      await fill(page, path);
      await waitEnabled(page);
      await page.locator('input[name="password"]').press("Enter");
      await expect
        .poll(
          () => hits.filter((hit) => hit.path.startsWith("/api/") && hit.method === "POST").length,
        )
        .toBe(2);
      expect(hits.some((hit) => hit.leaked)).toBe(false);

      await page.goto(path);
      await fill(page, path);
      await waitEnabled(page);
      await page.evaluate(() => {
        const form = document.querySelector("form");
        if (!form) throw new Error("sin formulario");
        form.requestSubmit();
      });
      await expect
        .poll(
          () => hits.filter((hit) => hit.path.startsWith("/api/") && hit.method === "POST").length,
        )
        .toBe(3);
      expect(hits.some((hit) => hit.leaked)).toBe(false);
      expect(await locationHasSecret(page)).toBe(false);
    });

    test(`${path}: sin JS, Enter no degrada a GET con credenciales`, async ({ browser }) => {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        baseURL: String(test.info().project.use.baseURL),
      });
      const page = await context.newPage();
      const hits = track(page);
      await page.goto(path);
      expect(await page.locator('button[type="submit"]').isDisabled()).toBe(true);
      await fill(page, path);
      await page.locator('input[name="password"]').press("Enter");
      await page.waitForTimeout(300);
      const parsed = new URL(page.url());
      expect(parsed.pathname).toBe(path);
      expect(parsed.search).toBe("");
      expect(hits.some((hit) => hit.leaked)).toBe(false);
      expect(hits.some((hit) => hit.method === "POST")).toBe(false);
      await context.close();
    });
  }
});
