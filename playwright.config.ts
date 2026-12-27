import { defineConfig, devices } from "@playwright/test";

// 3100 por defecto (CI). En local se puede mover con E2E_APP_PORT (y E2E_PG_PORT para la BD)
// si el puerto está ocupado: con `reuseExistingServer` un servidor ajeno en 3100 se reutilizaría.
const PORT = Number(process.env.E2E_APP_PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // WebKit (Safari) es opcional: `E2E_WEBKIT=1 pnpm test:e2e --project=webkit` (QA60-4).
    // Sin la variable no existe el proyecto y la CI no cambia.
    ...(process.env.E2E_WEBKIT === "1"
      ? [{ name: "webkit", use: { ...devices["Desktop Safari"] } }]
      : []),
  ],
  webServer: {
    // next dev + PostgreSQL efímero con migraciones (necesario para /register, F1-03).
    command: "pnpm exec tsx scripts/e2e-server.mts",
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Valores de prueba (sin secretos reales) para pasar la validación de src/core/env.
    env: {
      APP_URL: `http://127.0.0.1:${PORT}`,
      E2E_APP_PORT: String(PORT),
      ...(process.env.E2E_PRODUCTION === "1" ? { E2E_PRODUCTION: "1" } : {}),
    },
  },
});
