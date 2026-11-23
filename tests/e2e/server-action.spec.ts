import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { expect, test } from "@playwright/test";

const APP = "http://127.0.0.1:3100";
const PRODUCTION = process.env.E2E_EXPECT_PRODUCTION === "1";

function raw(
  headers: Record<string, string>,
  body: string,
): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: "127.0.0.1", port: 3100, path: "/dev/ui", method: "POST", headers },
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
    req.end(body);
  });
}

function setCookie(headers: IncomingHttpHeaders): string {
  const value = headers["set-cookie"];
  return Array.isArray(value) ? value.join("\n") : (value ?? "");
}

function replayHeaders(
  captured: Record<string, string>,
  override: Record<string, string>,
): Record<string, string> {
  const headers = new Headers();
  for (const [key, value] of Object.entries(captured)) {
    if (key === "content-length" || key === "host" || key === "connection") continue;
    headers.set(key, value);
  }
  headers.set("host", "127.0.0.1:3100");
  for (const [key, value] of Object.entries(override)) headers.set(key, value);
  return Object.fromEntries(headers.entries());
}

async function theme(page: import("@playwright/test").Page): Promise<string | undefined> {
  return (await page.context().cookies()).find((cookie) => cookie.name === "mlos-theme")?.value;
}

test.describe("setAppearance real", () => {
  test.skip(
    PRODUCTION,
    "En producción /dev/ui responde 404 por contrato. No se añade otra ruta para invocar la acción.",
  );

  test("Origin y Host se exigen antes de escribir la cookie; Next-Action no autoriza", async ({
    page,
  }) => {
    const posts: { headers: Record<string, string>; body: string }[] = [];
    await page.route("**/dev/ui", async (route) => {
      const req = route.request();
      if (req.method() === "POST") {
        posts.push({ headers: req.headers(), body: req.postData() ?? "" });
      }
      await route.continue();
    });

    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/dev/ui");
    await page.getByRole("radio", { name: "Oscuro" }).check();
    await expect.poll(() => theme(page)).toBe("dark");
    const real = posts.at(-1);
    expect(real?.headers["next-action"]).toBeTruthy();
    expect(real?.headers["content-type"]?.toLowerCase().startsWith("text/plain")).toBe(true);
    expect(real?.body.length).toBeGreaterThan(0);

    const ok = await raw(replayHeaders(real!.headers, { origin: APP }), real!.body);
    expect(ok.status).toBeLessThan(400);
    expect(setCookie(ok.headers)).toMatch(/mlos-theme=dark/);

    const cases: Record<string, string>[] = [
      { origin: "null" },
      { origin: "http://evil.test" },
      { origin: "http://localhost:3100" },
      { origin: "://no" },
      { origin: "" },
      { host: "evil.test" },
      {
        host: "web:3000",
        "x-forwarded-host": "127.0.0.1:3100",
        "x-forwarded-proto": "https",
      },
    ];
    for (const override of cases) {
      const rejected = await raw(replayHeaders(real!.headers, override), real!.body);
      expect(rejected.status, JSON.stringify(override)).toBe(403);
      expect(rejected.body).toContain("Petición no permitida");
      expect(rejected.body).not.toContain(real!.headers["next-action"] ?? "no-id");
      expect(setCookie(rejected.headers)).not.toMatch(/mlos-theme=|mlos-accent=/);
      expect(await theme(page)).toBe("dark");
    }

    const withoutOrigin = replayHeaders(real!.headers, {});
    delete withoutOrigin.origin;
    const missingOrigin = await raw(withoutOrigin, real!.body);
    expect(missingOrigin.status).toBe(403);
    expect(missingOrigin.body).toContain("Petición no permitida");
    expect(setCookie(missingOrigin.headers)).not.toMatch(/mlos-theme=/);
    expect(await theme(page)).toBe("dark");

    // Variante reportada como CR50-1 sobre 26f5921: Host ajeno y X-Forwarded-Host
    // con el host de APP_URL. Next, si llega a la acción, prefiere el reenviado.
    const crHeaders = replayHeaders(real!.headers, {
      origin: APP,
      host: "evil.example",
      "content-type": "text/plain",
      "x-forwarded-host": "127.0.0.1:3100",
      "x-forwarded-proto": "http",
    });
    delete crHeaders["x-requested-with"];
    const before = await theme(page);
    const accentBefore = (await page.context().cookies()).find(
      (cookie) => cookie.name === "mlos-accent",
    )?.value;
    const cr = await raw(crHeaders, real!.body);
    expect(cr.status).toBe(403);
    expect(cr.body).toContain('"code":"FORBIDDEN"');
    expect(cr.body).not.toContain("Invalid Server Actions request");
    expect(setCookie(cr.headers)).not.toMatch(/mlos-theme=|mlos-accent=/);
    expect(await theme(page)).toBe(before);
    expect(
      (await page.context().cookies()).find((cookie) => cookie.name === "mlos-accent")?.value,
    ).toBe(accentBefore);

    const forged = await raw(
      replayHeaders(real!.headers, { origin: APP, "next-action": "forjado-no-es-permiso" }),
      real!.body,
    );
    expect(forged.body).not.toContain("Petición no permitida");
    expect(setCookie(forged.headers)).not.toMatch(/mlos-theme=|mlos-accent=/);
    expect(await theme(page)).toBe("dark");

    await page.getByRole("radio", { name: "Claro" }).check();
    await expect.poll(() => theme(page)).toBe("light");
  });
});
