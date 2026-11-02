import { expect, test } from "@playwright/test";

test("la home carga con el nombre y el eslogan", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "MY LIFE OS" })).toBeVisible();
  await expect(page.getByText("Tu vida, en un solo lugar.")).toBeVisible();
});
