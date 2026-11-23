import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { expect, test } from "@playwright/test";

const PRODUCTION = process.env.E2E_EXPECT_PRODUCTION === "1";

function raw(
  baseURL: string,
  method: string,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  const url = new URL(baseURL);
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port,
        path,
        method,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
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

function cspHeader(headers: IncomingHttpHeaders): string {
  const value = headers["content-security-policy"];
  expect(value, "falta Content-Security-Policy").toBeTruthy();
  expect(Array.isArray(value)).toBe(false);
  const csp = String(value);
  // Node junta cabeceras repetidas con una coma. La política de esta app no usa comas.
  expect(csp).not.toContain(",");
  return csp;
}

function nonceOf(csp: string): string {
  const script = csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("script-src "));
  const match = script?.match(/'nonce-([A-Za-z0-9+/_-]+)'/);
  expect(match?.[1]).toBeTruthy();
  return match?.[1] ?? "";
}

function assertPolicy(csp: string): string {
  const nonce = nonceOf(csp);
  const directives = Object.fromEntries(
    csp.split(";").map((part) => {
      const [name, ...rest] = part.trim().split(/\s+/);
      return [name, rest];
    }),
  );
  expect(directives["default-src"]).toEqual(["'self'"]);
  expect(directives["script-src"]).toEqual(
    PRODUCTION ? ["'self'", `'nonce-${nonce}'`] : ["'self'", `'nonce-${nonce}'`, "'unsafe-eval'"],
  );
  expect(directives["style-src"]).toEqual(["'self'", "'unsafe-inline'"]);
  expect(directives["img-src"]).toEqual(["'self'", "data:", "blob:"]);
  expect(directives["font-src"]).toEqual(["'self'"]);
  expect(directives["connect-src"]).toEqual(PRODUCTION ? ["'self'"] : ["'self'", "ws:"]);
  expect(directives["object-src"]).toEqual(["'none'"]);
  expect(directives["base-uri"]).toEqual(["'self'"]);
  expect(directives["form-action"]).toEqual(["'self'"]);
  expect(directives["frame-ancestors"]).toEqual(["'none'"]);
  expect(directives["script-src"]?.join(" ")).not.toContain("unsafe-inline");
  expect(csp).not.toContain("*");
  return nonce;
}

function assertScripts(html: string, nonce: string): void {
  const tags = [...html.matchAll(/<script\b([^>]*)>/gi)].map((match) => match[1] ?? "");
  expect(tags.length).toBeGreaterThan(0);
  for (const attrs of tags) {
    expect(attrs).toContain(`nonce="${nonce}"`);
    const src = /(?:^|\s)src="([^"]*)"/.exec(attrs)?.[1];
    if (src) {
      expect(src.startsWith("/")).toBe(true);
      expect(src.toLowerCase()).not.toContain("javascript:");
    }
  }
}

test("el nonce de cada documento es nuevo, está en los scripts y no se acepta el del cliente", async ({
  baseURL,
}) => {
  const home = await raw(baseURL!, "GET", "/");
  const login = await raw(baseURL!, "GET", "/login");
  expect(home.status).toBe(200);
  expect(login.status).toBe(200);
  const homeNonce = assertPolicy(cspHeader(home.headers));
  const loginNonce = assertPolicy(cspHeader(login.headers));
  expect(homeNonce).not.toBe(loginNonce);
  assertScripts(home.body, homeNonce);
  assertScripts(login.body, loginNonce);
  expect(home.headers["x-content-type-options"]).toBe("nosniff");
  expect(home.headers["x-frame-options"]).toBe("DENY");
  expect(home.headers["x-powered-by"]).toBeUndefined();

  const forged = "forgednoncevalue";
  const spoofed = await raw(baseURL!, "GET", "/login", {
    "x-nonce": forged,
    "content-security-policy": `script-src 'nonce-${forged}'`,
    "content-security-policy-report-only": `script-src 'nonce-${forged}'`,
    "x-mylifeos-path": "/api/v1/spaces/01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70",
  });
  const spoofedNonce = assertPolicy(cspHeader(spoofed.headers));
  expect(spoofedNonce).not.toBe(forged);
  expect(spoofed.body).not.toContain(`nonce="${forged}"`);
  expect(spoofed.body).not.toContain("01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70");
  assertScripts(spoofed.body, spoofedNonce);
});

test("la redirección y la puerta reescrita llevan la misma CSP", async ({ baseURL }) => {
  const redirect = await raw(baseURL!, "GET", "/cuenta");
  expect(redirect.status).toBe(303);
  const location = new URL(String(redirect.headers.location), baseURL);
  expect(location.pathname).toBe("/login");
  expect(location.search).toBe("");
  assertPolicy(cspHeader(redirect.headers));
  expect(redirect.headers["x-content-type-options"]).toBe("nosniff");
  expect(redirect.headers["cache-control"]).toBe("no-store");

  const token = "a".repeat(43);
  const rewritten = await raw(
    baseURL!,
    "GET",
    "/api/v1/spaces/01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70",
    {
      cookie: `mlos_session=${token}`,
      "x-nonce": "forgednoncevalue",
      "x-mylifeos-path": "/login",
    },
  );
  expect(rewritten.status).toBe(401);
  expect(rewritten.body).toContain("UNAUTHENTICATED");
  expect(rewritten.body).not.toContain("01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70");
  const nonce = assertPolicy(cspHeader(rewritten.headers));
  expect(nonce).not.toBe("forgednoncevalue");
  expect(rewritten.headers["cache-control"]).toBe("no-store");
  expect(rewritten.headers["x-content-type-options"]).toBe("nosniff");
});

test("los scripts de la app hidratan y un script sin nonce no se ejecuta", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "MY LIFE OS" })).toBeVisible();
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Entrar" })).toBeEnabled();
  await page.goto("/register");
  await expect(page.getByRole("heading", { name: /Crear cuenta|Registro/ })).toBeVisible();
  expect(errors.filter((line) => /Content Security Policy/i.test(line))).toEqual([]);

  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  await page.addScriptTag({ content: "window.__myosCspProbe = 'ran'" }).catch(() => undefined);
  const probe = await page.evaluate(
    () => (window as unknown as { __myosCspProbe?: string }).__myosCspProbe,
  );
  expect(probe).toBeUndefined();
  expect(violations.length).toBeGreaterThan(0);
});

test("la acción de apariencia sigue guardando la cookie sin el contrato JSON de la API", async ({
  page,
}) => {
  test.skip(PRODUCTION, "el catálogo /dev/ui no se sirve en producción");
  const posts: { contentType: string; xrw: string; origin: string; nextAction: string }[] = [];
  await page.route("**/dev/ui", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const h = req.headers();
      posts.push({
        contentType: h["content-type"] ?? "",
        xrw: h["x-requested-with"] ?? "",
        origin: h.origin ?? "",
        nextAction: h["next-action"] ?? "",
      });
    }
    await route.continue();
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/dev/ui");
  await page.getByRole("radio", { name: "Oscuro" }).check();
  await expect
    .poll(
      async () =>
        (await page.context().cookies()).find((cookie) => cookie.name === "mlos-theme")?.value,
    )
    .toBe("dark");
  const hit = posts.find((post) => post.nextAction !== "");
  expect(hit, JSON.stringify(posts)).toBeTruthy();
  expect(hit?.contentType).toBe("text/plain;charset=UTF-8");
  expect(hit?.xrw).toBe("");
  expect(hit?.origin).toBe("http://127.0.0.1:3100");
  expect(hit?.nextAction).not.toBe("");
});
