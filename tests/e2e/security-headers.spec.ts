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
  const scriptSrc = loginHeaders["content-security-policy"]
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("script-src "));
  expect(scriptSrc).toContain("'nonce-");
  expect(scriptSrc).not.toContain("unsafe-inline");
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
