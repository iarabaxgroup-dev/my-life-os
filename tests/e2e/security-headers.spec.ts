import { expect, test } from "@playwright/test";

test("la home y el login envían las cabeceras de seguridad y no X-Powered-By", async ({
  request,
}) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
  expect(h["x-powered-by"]).toBeUndefined();

  const login = await request.get("/login");
  const loginHeaders = login.headers();
  expect(loginHeaders["x-content-type-options"]).toBe("nosniff");
  expect(loginHeaders["x-frame-options"]).toBe("DENY");
  expect(loginHeaders["content-security-policy"]).toContain("frame-ancestors 'none'");
  // La CSP con nonce sigue siendo de F1-06: aquí solo se comprueba que la página nueva no se queda sin las cabeceras base.
  expect(loginHeaders["content-security-policy"]).toContain("'unsafe-inline'");
});

test("la home no genera violaciones de CSP en consola", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "MY LIFE OS" })).toBeVisible();
  expect(errors.filter((e) => /Content Security Policy/i.test(e))).toEqual([]);
});
