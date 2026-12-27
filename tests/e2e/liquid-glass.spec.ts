import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { newPrisma, seedAccount, type SeededAccount } from "../helpers/e2e-shell-seed";

/**
 * Liquid Glass (D-039, F1-17) en `/dev/ui`. Comprueba estilos calculados, no capturas, para que
 * valga igual en Chromium y en WebKit (Safari, QA60-4): `E2E_WEBKIT=1 pnpm test:e2e
 * tests/e2e/liquid-glass.spec.ts --project=webkit`. WebKit expone el blur como
 * `-webkit-backdrop-filter` en versiones antiguas, de ahí `blurOf`.
 * Sin puertos fijos: usa `baseURL` (E2E_APP_PORT mueve el servidor).
 */

const APP = `http://127.0.0.1:${process.env.E2E_APP_PORT ?? 3100}`;

async function setCookies(
  page: Page,
  cookies: { theme?: string; style?: string; reduced?: string; accent?: string },
) {
  const list = [
    ["mlos-theme", cookies.theme],
    ["mlos-appearance-style", cookies.style],
    ["mlos-reduced-transparency", cookies.reduced],
    ["mlos-accent", cookies.accent],
  ] as const;
  await page
    .context()
    .addCookies(
      list.flatMap(([name, value]) => (value === undefined ? [] : [{ name, value, url: APP }])),
    );
}

/** Estilos calculados de la primera tarjeta del catálogo. */
function cardStyle(page: Page) {
  return page.evaluate(() => {
    const el = document.querySelector(".glass-card") as HTMLElement;
    const cs = getComputedStyle(el);
    return {
      radius: cs.borderTopLeftRadius,
      blur:
        cs.backdropFilter ||
        (cs as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter ||
        "none",
      background: cs.backgroundColor,
    };
  });
}

function buttonRadius(page: Page, name: string) {
  return page
    .getByRole("button", { name, exact: true })
    .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
}

const OPAQUE = /^rgb\(\d+, \d+, \d+\)$/; // sin canal alfa

test.describe("Liquid Glass (F1-17)", () => {
  test("por defecto es estándar: radios de F1-10 y atributos en <html>", async ({ page }) => {
    await page.goto("/dev/ui");
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-appearance-style", "standard");
    await expect(html).toHaveAttribute("data-reduced-transparency", "false");
    expect((await cardStyle(page)).radius).toBe("16px"); // rounded-2xl
    expect(await buttonRadius(page, "Primario")).toBe("8px"); // rounded-lg
  });

  test("elegir Liquid Glass cambia el material al instante y persiste tras recargar", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/dev/ui");
    await page.getByRole("radio", { name: "Liquid Glass" }).check();
    await expect(page.locator("html")).toHaveAttribute("data-appearance-style", "liquid-glass");

    const card = await cardStyle(page);
    expect(card.radius).toBe("28px");
    expect(card.blur).toMatch(/blur\(14px\)/);
    expect(card.blur).toMatch(/saturate\(1\.6\)|saturate\(160%\)/);
    expect(card.background).toBe("rgba(255, 255, 255, 0.82)");
    expect(await buttonRadius(page, "Primario")).toBe("999px");

    await expect
      .poll(
        async () =>
          (await page.context().cookies()).find((c) => c.name === "mlos-appearance-style")?.value,
      )
      .toBe("liquidGlass");
    // El HTML servido ya trae el estilo (sin script inline ni parpadeo).
    const served = await (await page.request.get("/dev/ui")).text();
    expect(served).toMatch(/<html[^>]*data-appearance-style="liquid-glass"/);
    await page.reload();
    await expect(page.getByRole("radio", { name: "Liquid Glass" })).toBeChecked();
    expect((await cardStyle(page)).radius).toBe("28px");

    await page.getByRole("radio", { name: "Estándar" }).check();
    await expect(page.locator("html")).toHaveAttribute("data-appearance-style", "standard");
    expect((await cardStyle(page)).radius).toBe("16px");
  });

  test("el tinte sigue al tema: oscuro y sistema en oscuro usan el tinte dark", async ({
    page,
  }) => {
    await setCookies(page, { theme: "dark", style: "liquidGlass" });
    await page.goto("/dev/ui");
    expect((await cardStyle(page)).background).toBe("rgba(19, 28, 51, 0.9)");

    await page.context().clearCookies();
    await setCookies(page, { theme: "system", style: "liquidGlass" });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/dev/ui");
    expect((await cardStyle(page)).background).toBe("rgba(19, 28, 51, 0.9)");
    await page.emulateMedia({ colorScheme: "light" });
    expect((await cardStyle(page)).background).toBe("rgba(255, 255, 255, 0.82)");
  });

  test("«Reducir transparencia» apaga el cristal (en cualquier estilo) y persiste", async ({
    page,
  }) => {
    await setCookies(page, { style: "liquidGlass", theme: "light" });
    await page.goto("/dev/ui");
    expect((await cardStyle(page)).blur).not.toBe("none");

    await page.getByRole("switch", { name: "Reducir transparencia" }).check();
    await expect(page.locator("html")).toHaveAttribute("data-reduced-transparency", "true");
    let card = await cardStyle(page);
    expect(card.blur).toBe("none");
    expect(card.background).toMatch(OPAQUE);
    expect(card.radius).toBe("28px"); // conserva la forma
    await expect
      .poll(
        async () =>
          (await page.context().cookies()).find((c) => c.name === "mlos-reduced-transparency")
            ?.value,
      )
      .toBe("1");
    const served = await (await page.request.get("/dev/ui")).text();
    expect(served).toMatch(/<html[^>]*data-reduced-transparency="true"/);
    await page.reload();
    await expect(page.getByRole("switch", { name: "Reducir transparencia" })).toBeChecked();

    // También con el estilo estándar: la tarjeta de F1-10 deja de ser translúcida.
    await page.getByRole("radio", { name: "Estándar" }).check();
    await expect(page.locator("html")).toHaveAttribute("data-appearance-style", "standard");
    card = await cardStyle(page);
    expect(card.blur).toBe("none");
    expect(card.background).toMatch(OPAQUE);

    await page.getByRole("switch", { name: "Reducir transparencia" }).uncheck();
    await expect(page.locator("html")).toHaveAttribute("data-reduced-transparency", "false");
  });

  test("contraste alto y colores forzados apagan el cristal sin interruptor", async ({ page }) => {
    await setCookies(page, { style: "liquidGlass", theme: "light" });
    await page.goto("/dev/ui");
    expect((await cardStyle(page)).blur).not.toBe("none");

    await page.emulateMedia({ contrast: "more" });
    let card = await cardStyle(page);
    expect(card.blur).toBe("none");
    expect(card.background).toMatch(OPAQUE);

    await page.emulateMedia({ contrast: "no-preference" });
    expect((await cardStyle(page)).blur).not.toBe("none");

    await page.emulateMedia({ forcedColors: "active" });
    card = await cardStyle(page);
    expect(card.blur).toBe("none");
  });

  test("el diálogo y el aviso usan el tinte fuerte y siguen operables con teclado", async ({
    page,
  }) => {
    await setCookies(page, { style: "liquidGlass", theme: "light" });
    await page.goto("/dev/ui");
    const opener = page.getByRole("button", { name: "Abrir diálogo" });
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Diálogo de ejemplo" });
    await expect(dialog).toBeVisible();
    const style = await dialog.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { radius: cs.borderTopLeftRadius, background: cs.backgroundColor };
    });
    expect(style.radius).toBe("28px");
    expect(style.background).toBe("rgba(255, 255, 255, 0.96)");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();

    await page.getByRole("button", { name: "Mostrar aviso" }).click();
    const toast = page.getByRole("status").locator(".glass-toast");
    await expect(toast).toContainText("Cambios guardados");
    expect(await toast.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe("22px");
  });

  test("el input conserva el borde visible y el de error en Liquid Glass", async ({ page }) => {
    await setCookies(page, { style: "liquidGlass", theme: "light" });
    await page.goto("/dev/ui");
    const radius = await page
      .getByLabel("Nombre")
      .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
    expect(radius).toBe("16px");
    const normal = await page
      .getByLabel("Nombre")
      .evaluate((el) => getComputedStyle(el).borderTopColor);
    const error = await page
      .getByLabel("Correo")
      .evaluate((el) => getComputedStyle(el).borderTopColor);
    expect(normal).toBe("rgb(100, 116, 139)"); // --border
    expect(error).toBe("rgb(185, 28, 28)"); // --danger: el estilo no pisa el borde de error
  });

  for (const theme of ["light", "dark"] as const) {
    for (const reduced of ["0", "1"] as const) {
      test(`axe sin violaciones AA con Liquid Glass (${theme}, reducir transparencia=${reduced})`, async ({
        page,
      }) => {
        await setCookies(page, { theme, style: "liquidGlass", reduced });
        await page.goto("/dev/ui");
        await expect(page.locator("html")).toHaveAttribute("data-appearance-style", "liquid-glass");
        const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
        expect(r.violations, JSON.stringify(r.violations, null, 2)).toEqual([]);
      });
    }
  }

  test("sin violaciones de CSP ni errores de consola con Liquid Glass", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" && /content security policy|refused to/i.test(m.text())) {
        problems.push(m.text());
      }
    });
    page.on("pageerror", (e) => problems.push(e.message));
    await setCookies(page, { theme: "dark", style: "liquidGlass" });
    await page.goto("/dev/ui");
    await page.getByRole("button", { name: "Abrir diálogo" }).click();
    await page.keyboard.press("Escape");
    expect(problems).toEqual([]);
  });
});

test.describe("Liquid Glass en /configuracion y app shell (F1-17)", () => {
  const db = newPrisma();
  let acc: SeededAccount;

  test.beforeAll(async () => {
    const tag = `f117-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    acc = await seedAccount(db, {
      email: `${tag}@test.local`,
      spaceName: "Espacio Glass",
    });
  });

  test.afterAll(async () => {
    try {
      if (acc) {
        await db.space.deleteMany({ where: { ownerId: acc.userId } });
        await db.user.deleteMany({ where: { id: acc.userId } });
      }
    } finally {
      await db.$disconnect();
    }
  });

  async function signIn(
    page: Page,
    extra: { theme?: string; style?: string; reduced?: string } = {},
  ) {
    await page.context().clearCookies();
    await page.context().addCookies([{ name: "mlos_session", value: acc.token, url: APP }]);
    await setCookies(page, extra);
  }

  function blurOf(page: Page, selector: string) {
    return page.evaluate((sel) => {
      const el = document.querySelector(sel) as HTMLElement;
      const cs = getComputedStyle(el);
      return {
        blur:
          cs.backdropFilter ||
          (cs as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter ||
          "none",
        topLeft: cs.borderTopLeftRadius,
        bottomLeft: cs.borderBottomLeftRadius,
      };
    }, selector);
  }

  test("Configuración > Apariencia guarda Liquid Glass y Reducir transparencia en BD y aplica glass-bar al shell", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    await page.goto("/configuracion");

    await expect(page.getByRole("heading", { level: 1, name: "Configuración" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Apariencia" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-appearance-style", "standard");

    // En estándar la navegación del shell no tiene blur.
    expect((await blurOf(page, ".shell-nav")).blur).toBe("none");

    // Activar Liquid Glass desde /configuracion: persiste en BD y tras recargar.
    await page.getByLabel("Liquid Glass").click();
    await expect(page.locator("html")).toHaveAttribute("data-appearance-style", "liquid-glass");
    await expect
      .poll(async () => {
        const row = await db.userPreference.findUnique({ where: { userId: acc.userId } });
        return row?.appearanceStyle;
      })
      .toBe("liquidGlass");

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-appearance-style", "liquid-glass");
    await expect(page.getByLabel("Liquid Glass")).toBeChecked();

    // La navegación del shell y la cabecera usan glass-surface; la barra inferior redondea arriba.
    const navStyle = await blurOf(page, ".shell-nav");
    const headerStyle = await blurOf(page, ".shell-header");
    expect(navStyle.blur).toContain("blur(");
    expect(navStyle.topLeft).toBe("32px");
    expect(navStyle.bottomLeft).toBe("0px");
    expect(headerStyle.blur).toContain("blur(");

    // En escritorio la sidebar sticky no redondea esquinas.
    await page.setViewportSize({ width: 1280, height: 800 });
    expect((await blurOf(page, ".shell-nav")).topLeft).toBe("0px");

    // Activar Reducir transparencia: persiste en BD y apaga el blur del shell.
    await page.getByRole("switch", { name: "Reducir transparencia" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-reduced-transparency", "true");
    await expect
      .poll(async () => {
        const row = await db.userPreference.findUnique({ where: { userId: acc.userId } });
        return row?.reducedTransparency;
      })
      .toBe(true);

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-reduced-transparency", "true");
    expect((await blurOf(page, ".shell-nav")).blur).toBe("none");
    expect((await blurOf(page, ".shell-header")).blur).toBe("none");
  });

  for (const theme of ["light", "dark"] as const) {
    test(`axe WCAG A/AA sin violaciones en /configuracion con Liquid Glass (${theme})`, async ({
      page,
    }) => {
      await signIn(page, { theme, style: "liquidGlass", reduced: "0" });
      await page.goto("/configuracion");
      await expect(page.locator("html")).toHaveAttribute("data-appearance-style", "liquid-glass");
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(r.violations, JSON.stringify(r.violations, null, 2)).toEqual([]);
    });
  }
});
