import { describe, expect, it } from "vitest";
import { APP_NAME, APP_SLOGAN } from "@/core/app-info";

describe("app-info", () => {
  it("expone el nombre y el eslogan de la app", () => {
    expect(APP_NAME).toBe("MY LIFE OS");
    expect(APP_SLOGAN).toBe("Tu vida, en un solo lugar.");
  });
});
