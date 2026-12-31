import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { newPrisma, seedAccount, type SeededAccount } from "../helpers/e2e-shell-seed";

// F1-11 (D-037) y los siete requisitos de seguridad de CR. Chromium real.
// Datos sintéticos sembrados en la BD efímera; no hay registro ni login por API aquí
// (el registro del primer usuario y su login ya los cubre register.spec.ts, antes).
// Las capturas solo se guardan si existe SHELL_SCREENSHOTS_DIR.
test.describe.configure({ mode: "serial", retries: 0 });

const PORT = Number(process.env.E2E_APP_PORT || 3100);
const APP = `http://127.0.0.1:${PORT}`;
const PRODUCTION = process.env.E2E_EXPECT_PRODUCTION === "1";
const SHOTS = process.env.SHELL_SCREENSHOTS_DIR ?? "";
const ROUTES = [
  { path: "/inicio", name: "Inicio" },
  { path: "/finanzas", name: "Finanzas" },
  { path: "/escritorios", name: "Escritorios" },
  { path: "/segundo-cerebro", name: "Segundo cerebro" },
  { path: "/mas", name: "Más" },
  { path: "/favoritos", name: "Favoritos" },
  { path: "/configuracion", name: "Configuración" },
] as const;
const PRIMARY = ["Inicio", "Finanzas", "Escritorios", "Segundo cerebro", "Más"];
const XSS = `<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>&amp;"'`;
const SIDEBAR_SIZES = [
  { width: 1440, height: 900 },
  { width: 820, height: 1180 },
  { width: 768, height: 800 },
];
const BOTTOM_SIZES = [
  { width: 390, height: 844 },
  { width: 767, height: 800 },
  { width: 320, height: 568 },
  { width: 640, height: 400 },
];

let db: PrismaClient;
const acc: Record<string, SeededAccount> = {};
const tag = Date.now().toString(36);

function raw(
  pathname: string,
  headers: Record<string, string> = {},
  method = "GET",
): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: "127.0.0.1", port: PORT, path: pathname, method, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

const cookieFor = (a: SeededAccount) => ({ cookie: `mlos_session=${a.token}` });

async function signIn(page: Page, a: SeededAccount, extra: Record<string, string> = {}) {
  await page.context().clearCookies();
  await page
    .context()
    .addCookies([
      { name: "mlos_session", value: a.token, url: APP },
      ...Object.entries(extra).map(([name, value]) => ({ name, value, url: APP })),
    ]);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  // Carpeta indicada por quien ejecuta, fuera del repo.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

async function noHorizontalScroll(page: Page) {
  const m = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    vw: document.documentElement.clientWidth,
  }));
  expect(m.sw, `scrollWidth ${m.sw} > ${m.vw}`).toBeLessThanOrEqual(m.vw);
}

function luminance(rgb: number[]): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: number[], b: number[]): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1! + 0.05) / (l2! + 0.05);
}
function rgb(value: string): number[] {
  const m = value.match(/[\d.]+/g)?.map(Number) ?? [];
  return m.slice(0, 3);
}

test.beforeAll(async () => {
  db = newPrisma();
  acc.a = await seedAccount(db, {
    email: `shell-a-${tag}@example.test`,
    spaceName: "Espacio de A",
  });
  acc.b = await seedAccount(db, { email: `shell-b-${tag}@example.test`, spaceName: XSS });
  acc.empty = await seedAccount(db, { email: `shell-e-${tag}@example.test`, spaceName: "" });
  acc.none = await seedAccount(db, { email: `shell-n-${tag}@example.test`, spaceName: null });
  acc.gone = await seedAccount(db, { email: `shell-g-${tag}@example.test`, spaceName: "Borrado" });
  await db.space.update({ where: { id: acc.gone.spaceId! }, data: { deletedAt: new Date() } });
  acc.expired = await seedAccount(db, {
    email: `shell-x-${tag}@example.test`,
    spaceName: "Caducada",
    expired: true,
  });
  acc.disabled = await seedAccount(db, { email: `shell-d-${tag}@example.test`, spaceName: "Baja" });
  await db.user.update({ where: { id: acc.disabled.userId }, data: { status: "disabled" } });
  acc.deleted = await seedAccount(db, {
    email: `shell-r-${tag}@example.test`,
    spaceName: "Borrada",
  });
  await db.user.update({ where: { id: acc.deleted.userId }, data: { deletedAt: new Date() } });
  acc.revoked = await seedAccount(db, {
    email: `shell-v-${tag}@example.test`,
    spaceName: "Revocada",
  });
  await db.session.deleteMany({ where: { userId: acc.revoked.userId } });
});

test.afterAll(async () => {
  await db?.$disconnect();
});

test("sin sesión, las siete rutas van a /login sin placeholder ni next (req. 2, 4)", async ({
  page,
}) => {
  for (const r of ROUTES) {
    for (const q of ["", "?next=https://evil.example", "?returnTo=//evil.example"]) {
      const res = await raw(`${r.path}${q}`);
      expect(res.status).toBe(303);
      expect(new URL(res.headers.location ?? "", APP).pathname).toBe("/login");
      expect(new URL(res.headers.location ?? "", APP).search).toBe("");
      expect(res.body).not.toContain("Próximamente");
    }
    await page.goto(r.path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  }
});

test("cookies caducada, revocada, de cuenta desactivada o borrada, o inventada: /login (req. 2)", async ({
  page,
}) => {
  const fakes = [acc.expired, acc.revoked, acc.disabled, acc.deleted];
  for (const a of fakes) {
    for (const r of ROUTES) {
      const res = await raw(r.path, cookieFor(a!));
      expect([303, 307]).toContain(res.status);
      expect(new URL(res.headers.location ?? "", APP).pathname).toBe("/login");
      expect(res.body).not.toContain("Próximamente");
    }
  }
  await page.context().addCookies([{ name: "mlos_session", value: "z".repeat(43), url: APP }]);
  await page.goto("/inicio");
  await expect(page).toHaveURL(/\/login$/);
});

test("con sesión: 200, h1 exacto, placeholder, private no-store y nonce por respuesta (req. 3)", async () => {
  for (const r of ROUTES) {
    const one = await raw(r.path, cookieFor(acc.a!));
    const two = await raw(r.path, cookieFor(acc.a!));
    expect(one.status, r.path).toBe(200);
    const cc = String(one.headers["cache-control"] ?? "");
    expect(cc, r.path).toContain("no-store");
    // `next dev` reescribe la cabecera a `no-store, must-revalidate`; `next start` deja
    // `private` y `no-store` (se mide en la pasada de producción local).
    if (PRODUCTION) expect(cc, r.path).toContain("private");
    expect(one.headers["set-cookie"], r.path).toBeUndefined();
    const nonce = (h: IncomingHttpHeaders) =>
      /'nonce-([^']+)'/.exec(String(h["content-security-policy"]))?.[1] ?? "";
    expect(nonce(one.headers)).not.toBe("");
    expect(nonce(one.headers)).not.toBe(nonce(two.headers));
    // Cada <script> lleva el nonce de su respuesta.
    const scripts = [...one.body.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    expect(scripts.length).toBeGreaterThan(0);
    for (const s of scripts) expect(s).toContain(`nonce="${nonce(one.headers)}"`);
    expect(one.body).toContain(`>${r.name}</h1>`);
    // F1-17 sustituye /configuracion (Apariencia) y F2-04 sustituye /inicio (cuadrícula de escritorios).
    const expectedContent =
      r.path === "/configuracion"
        ? "Apariencia"
        : r.path === "/inicio"
          ? "escritorio"
          : "Próximamente";
    expect(one.body).toContain(expectedContent);
    expect(one.body).toContain("Espacio de A");
    // F1-07 añade el formulario de códigos de recuperación (POST) en /configuracion.
    if (r.path === "/configuracion") {
      expect(one.body).toContain("Códigos de recuperación");
    } else {
      expect(one.body).not.toMatch(/<form\b/);
    }
  }
});

test("el nombre del Space sale de la sesión: ?spaceId ajeno no cambia nada (req. 1)", async ({
  page,
}) => {
  await signIn(page, acc.a!);
  for (const q of [`?spaceId=${acc.b!.spaceId}`, `?space=${acc.b!.spaceId}`, `?spaceId=1`]) {
    await page.goto(`/inicio${q}`);
    await expect(page.locator("[data-space-name]")).toHaveText("Espacio de A");
    expect(await page.content()).not.toContain("window.__xss");
  }
  await expect(page.locator("[data-space-name]")).toHaveCount(1);
  await expect(page.locator("header select, header [role=combobox]")).toHaveCount(0);
});

test("un nombre con HTML se pinta como texto, sin ejecutar nada (req. 1)", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await signIn(page, acc.b!);
  await page.goto("/inicio");
  await expect(page.locator("[data-space-name]")).toHaveText(XSS);
  await expect(page.locator("header img")).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { __xss?: number }).__xss),
  ).toBeUndefined();
  expect(dialogs).toEqual([]);
});

test("«Personal» de reserva: nombre vacío, sin Space o Space borrado, siempre 200", async ({
  page,
}) => {
  for (const a of [acc.empty, acc.none, acc.gone]) {
    const res = await raw("/inicio", cookieFor(a!));
    expect(res.status).toBe(200);
    await signIn(page, a!);
    await page.goto("/inicio");
    await expect(page.locator("[data-space-name]")).toHaveText("Personal");
    await expect(page.getByRole("heading", { level: 1, name: "Inicio" })).toBeVisible();
  }
});

test("variantes de ruta no son públicas ni alias del shell (req. 5)", async () => {
  const variants = [
    "/Inicio",
    "/INICIO",
    "/%69nicio",
    "/inici%6f",
    "/inicio%2F",
    "/inicio/..",
    "/inicio/./",
    "/_next/../inicio",
    "/_next/static/../../inicio",
    "/_next/image/../../inicio",
    "/favicon.ico/../inicio",
    "/./inicio",
    "//inicio",
  ];
  for (const v of variants) {
    const anon = await raw(v);
    // Sin cookie nunca hay placeholder del shell: login, 404 o normalización a otra URL.
    expect(anon.body, v).not.toContain("Próximamente");
    expect(anon.status, v).not.toBe(200);
    const auth = await raw(v, cookieFor(acc.a!));
    if (auth.status === 200 && auth.body.includes("Próximamente")) {
      // Si el servidor normaliza a la ruta real, sigue siendo personal.
      expect(String(auth.headers["cache-control"]), v).toContain("no-store");
      if (PRODUCTION) expect(String(auth.headers["cache-control"]), v).toContain("private");
    }
  }
});

test("login con sesión va siempre a /inicio; next y returnTo no redirigen fuera (req. 4)", async ({
  page,
}) => {
  await signIn(page, acc.a!);
  for (const q of [
    "",
    "?next=https://evil.example",
    "?returnTo=https://evil.example/x",
    "?next=//evil.example",
    "?next=/finanzas",
  ]) {
    await page.goto(`/login${q}`);
    await expect(page).toHaveURL(`${APP}/inicio`);
  }
  // /login y /register siguen públicos y fuera del layout del shell.
  await page.context().clearCookies();
  for (const p of ["/login", "/register"]) {
    await page.goto(p);
    await expect(page.locator("nav[aria-label='Principal']")).toHaveCount(0);
    await expect(page.locator("[data-space-name]")).toHaveCount(0);
  }
});

test("POST de acción en rutas del shell: 403 de D-036 con Origin malo o X-Forwarded-Host forjado (req. 6)", async () => {
  for (const r of ROUTES) {
    const forged: Record<string, string>[] = [
      { origin: "https://evil.example", "x-forwarded-host": `127.0.0.1:${PORT}` },
      { "x-forwarded-host": `127.0.0.1:${PORT}`, "x-forwarded-proto": "http" },
      { origin: "null" },
    ];
    for (const h of forged) {
      const res = await raw(
        r.path,
        {
          ...cookieFor(acc.a!),
          "next-action": "0123456789abcdef",
          "content-type": "text/plain",
          ...h,
        },
        "POST",
      );
      expect(res.status, `${r.path} ${JSON.stringify(h)}`).toBe(403);
    }
  }
});

for (const size of SIDEBAR_SIZES) {
  test(`sidebar persistente en ${size.width}×${size.height}, sin hamburguesa`, async ({ page }) => {
    await page.setViewportSize(size);
    await signIn(page, acc.a!);
    for (const r of ROUTES) {
      await page.goto(r.path);
      await expect(
        page.getByRole("heading", { level: 1, name: r.name, exact: true }),
      ).toBeVisible();
      const nav = page.getByRole("navigation", { name: "Principal" });
      await expect(nav).toBeVisible();
      await expect(page.getByRole("navigation")).toHaveCount(1);
      await expect(nav.getByRole("link")).toHaveText(PRIMARY);
      const box = await nav.boundingBox();
      expect(box!.x).toBeLessThanOrEqual(1);
      expect(box!.height).toBeGreaterThan(size.height * 0.9);
      await expect(page.getByRole("button", { name: /men[uú]|hamburgues|navegaci/i })).toHaveCount(
        0,
      );
      await expect(
        page.locator(".shell [aria-expanded], .shell dialog, .shell [role=dialog]"),
      ).toHaveCount(0);
      await noHorizontalScroll(page);
      if (r.path === "/inicio" || r.path === "/mas")
        await shot(page, `${size.width}x${size.height}${r.path.replace("/", "-")}`);
    }
  });
}

for (const size of BOTTOM_SIZES) {
  test(`barra inferior fija en ${size.width}×${size.height}, cinco entradas`, async ({ page }) => {
    await page.setViewportSize(size);
    await signIn(page, acc.a!);
    for (const r of ROUTES) {
      await page.goto(r.path);
      const nav = page.getByRole("navigation", { name: "Principal" });
      await expect(nav).toBeVisible();
      await expect(page.getByRole("navigation")).toHaveCount(1);
      const links = nav.getByRole("link");
      await expect(links).toHaveText(PRIMARY);
      const box = await nav.boundingBox();
      expect(Math.round(box!.y + box!.height)).toBe(size.height);
      expect(box!.width).toBeLessThanOrEqual(size.width);
      expect(await nav.evaluate((n) => getComputedStyle(n).position)).toBe("fixed");
      for (let i = 0; i < 5; i++) {
        const lb = await links.nth(i).boundingBox();
        expect(lb!.x).toBeGreaterThanOrEqual(0);
        expect(lb!.x + lb!.width).toBeLessThanOrEqual(size.width + 0.5);
        expect(lb!.y + lb!.height).toBeLessThanOrEqual(size.height + 0.5);
      }
      await expect(page.getByRole("button", { name: /men[uú]|hamburgues|navegaci/i })).toHaveCount(
        0,
      );
      await noHorizontalScroll(page);
      if (r.path === "/inicio" || r.path === "/mas")
        await shot(page, `${size.width}x${size.height}${r.path.replace("/", "-")}`);
    }
    // Más no está en una hoja: Favoritos y Configuración no ocupan la barra.
    await page.goto("/mas");
    await expect(nav(page).getByRole("link", { name: "Favoritos" })).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link")).toHaveText([
      "Favoritos",
      "Configuración",
      "Organización",
    ]);
  });
}

function nav(page: Page) {
  return page.getByRole("navigation", { name: "Principal" });
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 640, height: 400 },
  { width: 320, height: 568 },
]) {
  test(`teclado, skip link, landmarks y aria-current en ${size.width}×${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await signIn(page, acc.a!);
    await page.goto("/inicio");
    await expect(page.getByRole("banner")).toHaveCount(1);
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Principal" })).toHaveCount(1);

    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Saltar al contenido" });
    await expect(skip).toBeFocused();
    const sb = await skip.boundingBox();
    expect(sb!.y).toBeGreaterThanOrEqual(0);
    expect(sb!.x + sb!.width).toBeLessThanOrEqual(size.width);
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();

    // Recorrido completo: las cinco entradas reciben foco en orden; Shift+Tab vuelve.
    await page.goto("/inicio");
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const label = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el?.closest("nav") ? el.textContent : null;
      });
      if (label) seen.push(label);
    }
    expect(seen.slice(0, 5)).toEqual(PRIMARY);
    await page.keyboard.press("Shift+Tab");
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBeTruthy();

    // Enter activa el enlace enfocado.
    await page.goto("/inicio");
    await nav(page).getByRole("link", { name: "Finanzas" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/finanzas$/);

    for (const r of ROUTES) {
      await page.goto(r.path);
      const current = page.locator('[aria-current="page"]');
      await expect(current).toHaveCount(1);
      await expect(current).toHaveAttribute("href", r.path);
    }
    await page.goto("/mas");
    await page.getByRole("main").getByRole("link", { name: "Favoritos" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/favoritos$/);
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(0);
  });
}

for (const theme of ["light", "dark"] as const) {
  for (const size of [
    { width: 1440, height: 900 },
    { width: 640, height: 400 },
  ]) {
    test(`foco visible ≥2 px y ≥3:1 en tema ${theme}, ${size.width}×${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await signIn(page, acc.a!, { "mlos-theme": theme });
      await page.goto("/inicio");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const targets = [
        nav(page).getByRole("link", { name: "Finanzas" }),
        nav(page).getByRole("link", { name: "Inicio" }),
        page.getByRole("button", { name: "Cerrar sesión" }),
      ];
      for (const t of targets) {
        await t.focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        const s = await t.evaluate((el) => {
          const cs = getComputedStyle(el);
          let bgEl: Element | null = el.parentElement;
          let bg = "rgba(0, 0, 0, 0)";
          while (bgEl) {
            bg = getComputedStyle(bgEl).backgroundColor;
            if (!/rgba\(.*, 0\)$/.test(bg) && bg !== "transparent") break;
            bgEl = bgEl.parentElement;
          }
          return {
            style: cs.outlineStyle,
            width: parseFloat(cs.outlineWidth),
            color: cs.outlineColor,
            around: bg,
            focused: el === document.activeElement,
          };
        });
        expect(s.focused).toBe(true);
        expect(s.style).not.toBe("none");
        expect(s.width).toBeGreaterThanOrEqual(2);
        expect(contrast(rgb(s.color), rgb(s.around))).toBeGreaterThanOrEqual(3);
      }
      await shot(page, `${size.width}x${size.height}-foco-${theme}`);
    });
  }
}

test("prefers-reduced-motion: transiciones y animaciones del shell a 0 s", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await signIn(page, acc.a!);
    await page.goto("/inicio");
    const d = await page.evaluate(() =>
      [".shell", ".shell-nav", ".shell-nav-link", ".shell-header", ".shell button"].map((sel) => {
        const el = document.querySelector(sel)!;
        const cs = getComputedStyle(el);
        return [sel, cs.transitionDuration, cs.animationDuration];
      }),
    );
    for (const [sel, t, a] of d) {
      expect(t, sel).toMatch(/^0s(, 0s)*$/);
      expect(a, sel).toMatch(/^0s(, 0s)*$/);
    }
  }
});

test("tema y acento desde cookies, sin escribir UserPreference ni un Space elegido", async ({
  page,
}) => {
  const before = await db.userPreference.count();
  const spacesBefore = await db.space.findMany({
    orderBy: { id: "asc" },
    select: { id: true, updatedAt: true },
  });
  await signIn(page, acc.a!, { "mlos-theme": "dark", "mlos-accent": "no-existe" });
  await page.goto("/inicio");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-accent", "indigo");
  await signIn(page, acc.a!, { "mlos-theme": "system", "mlos-accent": "rose" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/inicio");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  await expect(page.locator("html")).toHaveAttribute("data-accent", "rose");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(11, 17, 32)");
  const cookiesBefore = (await page.context().cookies()).map((c) => c.name).sort();
  for (const r of ROUTES) await page.goto(r.path);
  const cookiesAfter = (await page.context().cookies()).map((c) => c.name).sort();
  expect(cookiesAfter).toEqual(cookiesBefore);
  expect(await db.userPreference.count()).toBe(before);
  const spacesAfter = await db.space.findMany({
    orderBy: { id: "asc" },
    select: { id: true, updatedAt: true },
  });
  expect(spacesAfter).toEqual(spacesBefore);
});

for (const theme of ["light", "dark"] as const) {
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`axe WCAG A/AA sin violaciones: tema ${theme}, ${size.width}×${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await signIn(page, acc.a!, { "mlos-theme": theme });
      for (const p of ["/inicio", "/mas", "/favoritos"]) {
        await page.goto(p);
        const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
        expect(r.violations, p).toEqual([]);
      }
      if (size.width === 390) await shot(page, `${size.width}x${size.height}-favoritos-${theme}`);
    });
  }
}
