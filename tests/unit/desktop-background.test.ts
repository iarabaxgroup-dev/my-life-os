import { describe, expect, it } from "vitest";
import {
  buildDesktopBackgroundStyle,
  desktopBackgroundDimOpacity,
  desktopBackgroundSchema,
  isPhotoBackground,
  normalizeDesktopBackground,
} from "@/modules/desktops/background";
import { blend, contrastRatio } from "@/ui/contrast";
import { ACCENTS, GLASS_TOKENS, THEME_TOKENS, type ResolvedTheme } from "@/ui/tokens";

describe("desktopBackgroundSchema y helpers (F2-06)", () => {
  it("acepta los 5 tipos de fondo válidos y construye CSS seguro", () => {
    const fileId = "0194b4d2-7a80-7000-8000-000000000001";
    const parsedPreset = desktopBackgroundSchema.parse({
      kind: "preset",
      preset: "aurora",
      dim: 0.2,
    });
    expect(isPhotoBackground(parsedPreset)).toBe(false);
    expect(buildDesktopBackgroundStyle(parsedPreset).backgroundImage).toContain("linear-gradient");

    const parsedSolid = desktopBackgroundSchema.parse({
      kind: "solid",
      color: "#1E293B",
      dim: 0.1,
    });
    expect(parsedSolid).toEqual({ kind: "solid", color: "#1e293b", dim: 0.1 });
    expect(buildDesktopBackgroundStyle(parsedSolid)).toEqual({ backgroundColor: "#1e293b" });

    const parsedGradient = desktopBackgroundSchema.parse({
      kind: "gradient",
      from: "#112233",
      to: "#445566",
      angle: 180,
      dim: 0,
    });
    expect(buildDesktopBackgroundStyle(parsedGradient).backgroundImage).toBe(
      "linear-gradient(180deg, #112233 0%, #445566 100%)",
    );

    const parsedImage = desktopBackgroundSchema.parse({
      kind: "image",
      fileId,
      fit: "cover",
      position: "top",
      dim: 0.35,
    });
    expect(isPhotoBackground(parsedImage)).toBe(true);
    expect(desktopBackgroundDimOpacity(parsedImage)).toBe(0.35);
    expect(buildDesktopBackgroundStyle(parsedImage)).toEqual({
      backgroundImage: `url("/api/v1/files/${fileId}")`,
      backgroundSize: "cover",
      backgroundPosition: "top",
      backgroundRepeat: "no-repeat",
    });

    expect(normalizeDesktopBackground({})).toEqual({ kind: "none" });
  });

  it("rechaza propiedades extra, colores inválidos, dim > 0.75 y fileId no UUID (Zod strict)", () => {
    expect(desktopBackgroundSchema.safeParse({ kind: "none", extra: 1 }).success).toBe(false);
    expect(desktopBackgroundSchema.safeParse({ kind: "solid", color: "red", dim: 0 }).success).toBe(
      false,
    );
    expect(
      desktopBackgroundSchema.safeParse({ kind: "preset", preset: "aurora", dim: 0.9 }).success,
    ).toBe(false);
    expect(
      desktopBackgroundSchema.safeParse({ kind: "image", fileId: "../etc/passwd" }).success,
    ).toBe(false);
    expect(
      desktopBackgroundSchema.safeParse({
        kind: "gradient",
        from: "#000000",
        to: "#ffffff",
        angle: 500,
      }).success,
    ).toBe(false);
  });

  it("D-039: el tinte Strong sobre cualquier foto de fondo cumple WCAG AA (≥ 4,5:1) en ambos temas", () => {
    const worstCasePhotoColors = [
      "#000000",
      "#ffffff",
      "#ff0000",
      "#00ff00",
      "#0000ff",
      "#f59e0b",
      "#1e293b",
    ];
    const themes: ResolvedTheme[] = ["light", "dark"];

    for (const theme of themes) {
      const tokens = theme === "light" ? THEME_TOKENS.light : THEME_TOKENS.dark;
      const glass = theme === "light" ? GLASS_TOKENS.light : GLASS_TOKENS.dark;
      for (const photoColor of worstCasePhotoColors) {
        const strongSurface = blend(glass.tint, glass.strongAlpha, photoColor);
        expect(contrastRatio(tokens.fg, strongSurface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.muted, strongSurface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.danger, strongSurface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tokens.success, strongSurface)).toBeGreaterThanOrEqual(4.5);
        for (const accent of Object.values(ACCENTS)) {
          const accentHex = theme === "light" ? accent.light.accent : accent.dark.accent;
          expect(contrastRatio(accentHex, strongSurface)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
