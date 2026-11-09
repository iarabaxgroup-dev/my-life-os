import { expect, test } from "@playwright/test";

const SPACE = "01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70";

test("sin sesión, una ruta privada vuelve al login y la API no dice si el recurso existe", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "MY LIFE OS" })).toBeVisible();
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();

  await page.goto("/cuenta");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  expect(page.url()).not.toContain("cuenta");

  const api = await request.get(`/api/v1/spaces/${SPACE}`);
  expect(api.status()).toBe(401);
  expect(api.headers()["cache-control"]).toBe("no-store");
  const body = await api.text();
  expect(body).toContain("UNAUTHENTICATED");
  expect(body).not.toContain(SPACE);
  expect(body).not.toContain("Espacio");

  const logout = await request.post("/api/v1/auth/logout", {
    headers: {
      origin: "http://127.0.0.1:3100",
      "content-type": "application/json",
      "x-requested-with": "myos",
    },
    data: "{}",
  });
  expect(logout.status()).toBe(204);

  const loginGet = await request.get("/api/v1/auth/login");
  expect(loginGet.status()).toBe(405);
});

test("una cookie inválida o con forma de token pero sin fila tampoco entra", async ({ page }) => {
  await page.context().addCookies([
    {
      name: "mlos_session",
      value: "no-es-un-token",
      url: "http://127.0.0.1:3100",
    },
  ]);
  await page.goto("/cuenta");
  await expect(page).toHaveURL(/\/login$/);

  await page.context().clearCookies();
  await page.context().addCookies([
    {
      name: "mlos_session",
      value: "a".repeat(43),
      url: "http://127.0.0.1:3100",
    },
  ]);
  await page.goto("/api/v1/spaces/01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70");
  await expect(page.getByText("UNAUTHENTICATED")).toBeVisible();
  expect(await page.content()).not.toContain("01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70");
});
