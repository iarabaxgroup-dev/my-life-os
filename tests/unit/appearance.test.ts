import { describe, expect, it } from "vitest";
import { InvalidAppearanceError, validateAppearance } from "@/server/preferences/appearance";
import { parseAppearance } from "@/ui/appearance";
import { accentFromHex } from "@/ui/tokens";

describe("apariencia", () => {
  it("cookies inválidas caen a system/indigo", () => {
    expect(parseAppearance("<script>", "javascript:")).toEqual({
      theme: "system",
      accent: "indigo",
    });
    expect(parseAppearance("dark", "rose")).toEqual({ theme: "dark", accent: "rose" });
  });
  it("el servidor rechaza tema o acento fuera de lista", () => {
    expect(() => validateAppearance({ theme: "neon", accent: "indigo" })).toThrow(
      InvalidAppearanceError,
    );
    expect(() => validateAppearance({ theme: "dark", accent: "#123456" })).toThrow(
      InvalidAppearanceError,
    );
    expect(() => validateAppearance({ theme: "dark", accent: "toString" })).toThrow(
      InvalidAppearanceError,
    );
    expect(validateAppearance({ theme: "light", accent: "amber" })).toEqual({
      theme: "light",
      accent: "amber",
    });
  });
  it("accentFromHex mapea el valor de BD y cae a indigo si es desconocido", () => {
    expect(accentFromHex("#4F46E5")).toBe("indigo");
    expect(accentFromHex("#b45309")).toBe("amber");
    expect(accentFromHex("#000000")).toBe("indigo");
  });
});
