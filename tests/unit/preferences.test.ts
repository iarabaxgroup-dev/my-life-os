import { describe, expect, it } from "vitest";
import { ValidationError, toHttpError } from "@/core/errors";
import { validateAppearance } from "@/server/preferences/appearance";
import { isIanaTimeZone, validatePreferencesPatch } from "@/server/preferences/preferences";
import { edgeDecision } from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";
import { APPEARANCE_STYLES, appearanceStyleAttr } from "@/ui/tokens";
import { parseReducedTransparency } from "@/ui/appearance";

const TOKEN = "a".repeat(43);

function rejects(input: unknown) {
  try {
    validatePreferencesPatch(input);
  } catch (e) {
    return e;
  }
  throw new Error("debía fallar");
}

describe("preferencias (F1-12)", () => {
  it("acepta cada campo por separado y juntos", () => {
    expect(validatePreferencesPatch({ maxDesktops: 1 })).toEqual({ maxDesktops: 1 });
    expect(validatePreferencesPatch({ maxDesktops: 10 })).toEqual({ maxDesktops: 10 });
    expect(validatePreferencesPatch({ timezone: "America/New_York" })).toEqual({
      timezone: "America/New_York",
    });
    expect(validatePreferencesPatch({ timezone: "UTC" })).toEqual({ timezone: "UTC" });
    expect(
      validatePreferencesPatch({
        theme: "dark",
        accent: "rose",
        appearanceStyle: "liquidGlass",
        locale: "es-ES",
        timezone: "Europe/Madrid",
        maxDesktops: 5,
        reducedMotion: true,
        reducedTransparency: true,
      }),
    ).toMatchObject({
      appearanceStyle: "liquidGlass",
      reducedMotion: true,
      reducedTransparency: true,
    });
  });

  it.each([
    {},
    null,
    [],
    "x",
    { maxDesktops: 0 },
    { maxDesktops: 11 },
    { maxDesktops: 2.5 },
    { maxDesktops: "3" },
    { maxDesktops: -1 },
    { accent: "#4f46e5" },
    { accent: "magenta" },
    { theme: "neon" },
    { appearanceStyle: "liquid-glass" },
    { appearanceStyle: "LiquidGlass" },
    { locale: "en-US" },
    { timezone: "Mars/Olympus" },
    { timezone: "europe/madrid" },
    { timezone: "x".repeat(65) },
    { reducedMotion: "true" },
    { reducedTransparency: "true" },
    { reducedTransparency: 1 },
    { userId: "user-ajeno" },
    { theme: "dark", spaceId: "space-ajeno" },
    { startDesktopId: "00000000-0000-0000-0000-000000000000" },
    { notificationSettings: {} },
  ])("rechaza %j con 400", (input) => {
    const e = rejects(input);
    expect(e).toBeInstanceOf(ValidationError);
    const http = toHttpError(e);
    expect(http.status).toBe(400);
    expect(JSON.stringify(http.body)).not.toContain("user-ajeno");
    expect(JSON.stringify(http.body)).not.toContain("space-ajeno");
  });

  it("zona IANA exacta del runtime", () => {
    expect(isIanaTimeZone("Europe/Madrid")).toBe(true);
    expect(isIanaTimeZone("Europe/madrid")).toBe(false);
    expect(isIanaTimeZone("")).toBe(false);
  });

  it("setAppearance acepta el estilo como opcional y solo de la lista (D-039)", () => {
    expect(APPEARANCE_STYLES).toEqual(["standard", "liquidGlass"]);
    expect(validateAppearance({ theme: "dark", accent: "rose" })).toEqual({
      theme: "dark",
      accent: "rose",
    });
    expect(
      validateAppearance({ theme: "dark", accent: "rose", appearanceStyle: "liquidGlass" }),
    ).toMatchObject({ appearanceStyle: "liquidGlass" });
    expect(() =>
      validateAppearance({ theme: "dark", accent: "rose", appearanceStyle: "glass" }),
    ).toThrow(ValidationError);
    expect(appearanceStyleAttr("liquidGlass")).toBe("liquid-glass");
    expect(appearanceStyleAttr("standard")).toBe("standard");
  });

  it("la ruta de preferencias es privada: sin token se deniega y con token pasa al handler", () => {
    expect(edgeDecision("/api/v1/preferences", null)).toEqual({ kind: "deny", surface: "api" });
    expect(edgeDecision("/api/v1/preferences", "corto")).toEqual({ kind: "deny", surface: "api" });
    expect(edgeDecision("/api/v1/preferences", TOKEN)).toEqual({
      kind: "api",
      pathname: "/api/v1/preferences",
    });
    expect(edgeDecision("/api/v1/preferences/", TOKEN)).toMatchObject({ kind: "api" });
    // Comparación exacta: otras formas siguen por la puerta Node.
    for (const p of ["/api/v1/Preferences", "/api/v1/preferences/x", "/api/v1/%70references"]) {
      expect(edgeDecision(p, TOKEN)).toMatchObject({ kind: "verify" });
    }
    expect(isGuardedApiMutation("/api/v1/preferences", "PATCH")).toBe(true);
    expect(isGuardedApiMutation("/api/v1/preferences", "GET")).toBe(false);
  });

  it("la cookie de «Reducir transparencia» solo activa con `1` (D-039)", () => {
    expect(parseReducedTransparency("1")).toBe(true);
    for (const raw of ["0", "true", "", undefined, 1])
      expect(parseReducedTransparency(raw)).toBe(false);
  });
});
