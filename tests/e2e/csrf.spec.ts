import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { expect, test } from "@playwright/test";

const APP = "http://127.0.0.1:3100";

const rawOk = {
  origin: APP,
  host: "127.0.0.1:3100",
  "x-requested-with": "myos",
  "content-type": "application/json",
};

function raw(
  method: string,
  path: string,
  headers: Record<string, string>,
  body = "",
): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ hostname: "127.0.0.1", port: 3100, path, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () =>
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        }),
      );
    });
    req.on("error", reject);
    req.end(body);
  });
}

const okHeaders = {
  origin: APP,
  "x-requested-with": "myos",
  "content-type": "application/json",
};

test("Origin ausente, ajeno o malformado y X-Requested-With incorrecto responden 403", async ({
  request,
}) => {
  const probe = { email: "probe@example.test", password: "short" };
  const absent = await request.post("/api/v1/auth/login", { data: probe });
  expect(absent.status()).toBe(403);
  expect(await absent.json()).toEqual({
    error: { code: "FORBIDDEN", message: "Petición no permitida" },
  });
  expect(absent.headers()["cache-control"]).toBe("no-store");
  expect(absent.headers()["content-security-policy"]).toContain("script-src");
  expect(absent.headers()["set-cookie"] ?? "").not.toContain("mlos_session=");

  for (const origin of ["http://evil.test", "http://localhost:3100", "null", "://no"]) {
    const res = await request.post("/api/v1/auth/login", {
      headers: { ...okHeaders, origin },
      data: probe,
    });
    expect(res.status(), origin).toBe(403);
    expect((await res.text()).includes("short")).toBe(false);
  }

  const wrongHeader = await request.post("/api/v1/auth/login", {
    headers: { ...okHeaders, "x-requested-with": "XMLHttpRequest" },
    data: probe,
  });
  expect(wrongHeader.status()).toBe(403);
  const missingHeader = await request.post("/api/v1/auth/login", {
    headers: { origin: APP, "content-type": "application/json" },
    data: probe,
  });
  expect(missingHeader.status()).toBe(403);
});

test("el Content-Type que no es JSON es 415 y no adelanta a un 403", async ({ request }) => {
  const plain = await request.post("/api/v1/auth/login", {
    headers: { ...okHeaders, "content-type": "text/plain" },
    data: "no-json",
  });
  expect(plain.status()).toBe(415);
  expect(await plain.json()).toEqual({
    error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Esta operación solo acepta JSON" },
  });
  const scriptSrc = plain
    .headers()
    ["content-security-policy"]?.split(";")
    .find((part) => part.trim().startsWith("script-src"));
  expect(scriptSrc).not.toContain("unsafe-inline");

  const form = await request.post("/api/v1/auth/register", {
    headers: { ...okHeaders, "content-type": "application/x-www-form-urlencoded" },
    data: "email=a@b.test",
  });
  expect(form.status()).toBe(415);

  const early = await request.post("/api/v1/auth/logout", {
    headers: { "content-type": "text/plain" },
    data: "x",
  });
  expect(early.status()).toBe(403);

  const charset = await request.post("/api/v1/auth/login", {
    headers: { ...okHeaders, "content-type": "application/json; charset=utf-8" },
    data: { email: "probe@example.test", password: "short" },
  });
  expect(charset.status()).toBe(400);
  expect(await charset.text()).not.toContain("short");
});

test("el Host tiene que ser el de APP_URL y X-Forwarded-Host no lo sustituye", async () => {
  const body = "{}";
  const wrong = await raw("POST", "/api/v1/auth/login", { ...rawOk, host: "evil.test" }, body);
  expect(wrong.status).toBe(403);
  expect(wrong.body).not.toContain("mlos_session");

  const forwarded = await raw(
    "POST",
    "/api/v1/auth/login",
    {
      ...rawOk,
      host: "web:3000",
      "x-forwarded-host": "127.0.0.1:3100",
      "x-forwarded-proto": "http",
      "x-myos-socket-ip": "10.0.0.8",
      "x-myos-socket-mac": "forged",
    },
    body,
  );
  expect(forwarded.status).toBe(403);
  expect(forwarded.body).not.toContain("forged");
  expect(forwarded.body).not.toContain("10.0.0.8");

  const ignored = await raw(
    "POST",
    "/api/v1/auth/login",
    {
      ...rawOk,
      "x-forwarded-host": "evil.test",
      "x-forwarded-proto": "https",
    },
    JSON.stringify({ email: "probe@example.test", password: "short" }),
  );
  expect(ignored.status).toBe(400);
  expect(ignored.body).not.toContain("short");
});

function cookieHeader(headers: IncomingHttpHeaders): string {
  const value = headers["set-cookie"];
  return Array.isArray(value) ? value.join("\n") : (value ?? "");
}

test("Next-Action no exime a la API ni muta con un GET", async ({ request }) => {
  const probe = { email: "probe-action@example.test", password: "short" };
  const missing = await request.post("/api/v1/auth/login", {
    headers: { ...okHeaders, "x-requested-with": "otro", "next-action": "forjado" },
    data: probe,
  });
  expect(missing.status()).toBe(403);
  expect(cookieHeader(missing.headers())).not.toMatch(/mlos_session=/);

  const plain = await request.post("/api/v1/auth/login", {
    headers: { ...okHeaders, "content-type": "text/plain", "next-action": "forjado" },
    data: "no-json",
  });
  expect(plain.status()).toBe(415);
  expect(cookieHeader(plain.headers())).not.toMatch(/mlos_session=/);

  const stillApi = await request.post("/api/v1/auth/login", {
    headers: { ...okHeaders, "next-action": "forjado" },
    data: probe,
  });
  expect(stillApi.status()).toBe(400);
  expect(await stillApi.text()).not.toContain("short");
  expect(cookieHeader(stillApi.headers())).not.toMatch(/mlos_session=/);

  const getAction = await request.get("/login", { headers: { "next-action": "forjado" } });
  expect(getAction.status()).toBe(200);
  expect(cookieHeader(getAction.headers())).not.toMatch(/mlos-theme=/);
});

test("un GET no cierra sesión y una API privada sigue en 401", async ({ request }) => {
  const getLogout = await request.get("/api/v1/auth/logout");
  expect(getLogout.status()).toBe(405);

  // F1-13: POST /api/v1/files es una mutación multipart protegida por D-036 antes de auth.
  const filesNoCsrf = await request.post("/api/v1/files", {
    headers: { "content-type": "text/plain" },
    data: "no",
  });
  expect(filesNoCsrf.status()).toBe(403);
  expect(await filesNoCsrf.json()).toEqual({
    error: { code: "FORBIDDEN", message: "Petición no permitida" },
  });

  const filesWrongMedia = await request.post("/api/v1/files", {
    headers: { origin: APP, "x-requested-with": "myos", "content-type": "text/plain" },
    data: "no",
  });
  expect(filesWrongMedia.status()).toBe(415);

  const filesNoSession = await request.post("/api/v1/files", {
    headers: { origin: APP, "x-requested-with": "myos" },
    multipart: {
      file: {
        name: "probe.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hola"),
      },
    },
  });
  expect(filesNoSession.status()).toBe(401);
  expect(await filesNoSession.json()).toEqual({
    error: { code: "UNAUTHENTICATED", message: "Necesitas iniciar sesión" },
  });

  const privatePost = await request.post("/api/v1/spaces/01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70", {
    headers: okHeaders,
    data: {},
  });
  expect(privatePost.status()).toBe(401);
  expect(await privatePost.text()).not.toContain("01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70");
});
