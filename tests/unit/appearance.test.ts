import { describe, expect, it } from "vitest";
import { ValidationError, toHttpError } from "@/core/errors";
import { validateAppearance } from "@/server/preferences/appearance";
import { accentSchema, parseAppearance, themeSchema } from "@/ui/appearance";
import { ACCENTS, ACCENT_KEYS } from "@/ui/tokens";

function rejection(input: unknown) {
  try {
    validateAppearance(input);
  } catch (e) {
    return e;
  }
  throw new Error("debía fallar");
}

describe("apariencia", () => {
  it("cookies inválidas caen a system/indigo (sin error)", () => {
    const std = { appearanceStyle: "standard" };
    expect(parseAppearance("<script>", "javascript:")).toEqual({
      theme: "system",
      accent: "indigo",
      ...std,
    });
    expect(parseAppearance(undefined, "#4f46e5")).toEqual({
      theme: "system",
      accent: "indigo",
      ...std,
    });
    expect(parseAppearance("dark", "rose")).toEqual({ theme: "dark", accent: "rose", ...std });
    expect(parseAppearance("dark", "rose", "liquidGlass").appearanceStyle).toBe("liquidGlass");
    for (const bad of ["liquid-glass", "LiquidGlass", "", "<x>", 1, null]) {
      expect(parseAppearance("dark", "rose", bad).appearanceStyle).toBe("standard");
    }
  });

  it("ACCENT_KEYS son exactamente las claves de ACCENTS", () => {
    expect([...ACCENT_KEYS].sort()).toEqual(Object.keys(ACCENTS).sort());
  });

  it("los esquemas Zod aceptan todas las claves válidas", () => {
    for (const k of Object.keys(ACCENTS)) expect(accentSchema.parse(k)).toBe(k);
    for (const t of ["light", "dark", "system"]) expect(themeSchema.parse(t)).toBe(t);
    expect(validateAppearance({ theme: "light", accent: "amber" })).toEqual({
      theme: "light",
      accent: "amber",
    });
  });

  it.each([
    { theme: "neon", accent: "indigo" },
    { theme: "dark", accent: "#4f46e5" },
    { theme: "dark", accent: "#123456" },
    { theme: "dark", accent: "toString" },
    { theme: "dark", accent: "INDIGO" },
    { theme: "dark" },
    null,
    {
      theme: "dark",
      accent: "indigo",
      userId: "user-ajeno",
      spaceId: "space-ajeno",
      role: "owner",
    },
  ])("rechaza %j con ValidationError → 400", (input) => {
    const e = rejection(input);
    expect(e).toBeInstanceOf(ValidationError);
    const http = toHttpError(e);
    expect(http.status).toBe(400);
    expect(http.body.error.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(http.body)).not.toContain("#123456");
    expect(JSON.stringify(http.body)).not.toContain("user-ajeno");
    expect(JSON.stringify(http.body)).not.toContain("space-ajeno");
  });
});
