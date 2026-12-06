import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const APP = `http://127.0.0.1:${process.env.E2E_APP_PORT ?? 3100}`;
const ACCENTS = ["indigo", "blue", "violet", "emerald", "rose", "amber"];

async function bg(page: Page) {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

async function axeContrast(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations, JSON.stringify(r.violations, null, 2)).toEqual([]);
}

test.describe("design system (F1-10)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`axe sin violaciones AA en tema ${theme} con todos los acentos`, async ({
      page,
      context,
    }) => {
      for (const accent of ACCENTS) {
        await context.addCookies([
          { name: "mlos-theme", value: theme, url: APP },
          { name: "mlos-accent", value: accent, url: APP },
        ]);
        await page.goto("/dev/ui");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator("html")).toHaveAttribute("data-accent", accent);
        await axeContrast(page);
      }
    });
  }

  test("system sigue prefers-color-scheme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/dev/ui");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    expect(await bg(page)).toBe("rgb(11, 17, 32)");
    await page.emulateMedia({ colorScheme: "light" });
    expect(await bg(page)).toBe("rgb(245, 247, 251)");
    await axeContrast(page);
  });

  test("el cambio de tema se aplica al instante y persiste sin parpadeo tras recargar", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/dev/ui");
    await page.getByRole("radio", { name: "Oscuro" }).check();
    expect(await bg(page)).toBe("rgb(11, 17, 32)");
    await page.getByRole("radio", { name: "Esmeralda" }).check();
    await expect
      .poll(
        async () => (await page.context().cookies()).find((c) => c.name === "mlos-accent")?.value,
      )
      .toBe("emerald");
    // El HTML servido ya trae el tema: sin script inline ni parpadeo.
    const res = await page.request.get("/dev/ui");
    expect(await res.text()).toMatch(/<html[^>]*data-theme="dark"[^>]*data-accent="emerald"/);
    await page.reload();
    await expect(page.getByRole("radio", { name: "Oscuro" })).toBeChecked();
  });

  test("diálogo accesible con teclado y aviso anunciado", async ({ page }) => {
    await page.goto("/dev/ui");
    const opener = page.getByRole("button", { name: "Abrir diálogo" });
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Diálogo de ejemplo" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();

    await page.getByRole("button", { name: "Mostrar aviso" }).click();
    await expect(page.getByRole("status")).toContainText("Cambios guardados");
  });
});
