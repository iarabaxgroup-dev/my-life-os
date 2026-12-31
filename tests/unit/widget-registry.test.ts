import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import {
  WIDGET_BREAKPOINTS,
  assertWidgetDefinition,
  getDefaultWidgetConfig,
  getWidgetDefinition,
  listWidgetDefinitions,
  maxColsForBreakpoint,
  resolveWidgetDimensions,
  validateWidgetConfig,
  validateWidgetInstanceInput,
} from "@/modules/widgets";

describe("widget registry (F2-03)", () => {
  it("todos los widgets registrados tienen tamaños S/M/L/XL válidos dentro de 12/8/4 cols y defaultConfig válido", () => {
    const defs = listWidgetDefinitions();
    expect(defs.length).toBeGreaterThanOrEqual(3);

    for (const def of defs) {
      expect(getWidgetDefinition(def.type)).toBe(def);
      expect(def.allowedSizes).toContain(def.defaultSize);

      // La config por defecto debe superar su propio esquema Zod
      const validatedDefault = validateWidgetConfig(def.type, def.defaultConfig);
      expect(validatedDefault).toEqual(def.defaultConfig);

      // Dimensiones coherentes en lg (12), md (8) y sm (4)
      for (const bp of WIDGET_BREAKPOINTS) {
        const cols = maxColsForBreakpoint(bp);
        for (const size of def.allowedSizes) {
          const dim = resolveWidgetDimensions(def.type, size, bp);
          expect(dim.minW).toBeGreaterThanOrEqual(1);
          expect(dim.w).toBeGreaterThanOrEqual(dim.minW);
          expect(dim.w).toBeLessThanOrEqual(dim.maxW);
          expect(dim.maxW).toBeLessThanOrEqual(cols);
          expect(dim.minH).toBeGreaterThanOrEqual(1);
          expect(dim.h).toBeGreaterThanOrEqual(dim.minH);
          expect(dim.h).toBeLessThanOrEqual(dim.maxH);
        }
      }
    }
  });

  it("tipo de widget desconocido o vacío lanza ValidationError (400)", () => {
    for (const bad of ["inexistente", "", "   ", null, 123]) {
      let caught: unknown;
      try {
        assertWidgetDefinition(bad);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ValidationError);
      expect((caught as ValidationError).status).toBe(400);
    }
  });

  it("config inválida o con claves extra (Zod strict) lanza ValidationError (400)", () => {
    expect(validateWidgetConfig("clock", { format24h: false })).toEqual({
      format24h: false,
      showSeconds: false,
      showDate: true,
      timezone: "Europe/Madrid",
    });

    for (const badConfig of [
      { format24h: "yes" },
      { format24h: true, extraKey: 1 },
      null,
      "string",
    ]) {
      let caught: unknown;
      try {
        validateWidgetConfig("clock", badConfig);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ValidationError);
      expect((caught as ValidationError).status).toBe(400);
    }

    // quick-launcher rechaza javascript:, protocol-relative, backslashes, control chars y http(s) sin host (CR78-1 / QA78-2 / QA78-3)
    for (const badHref of [
      "javascript:alert(1)",
      "data:text/html,hi",
      "//evil.example/path",
      "/\\evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "http://",
      "https://",
      "http://example.com/a\nb",
    ]) {
      expect(() =>
        validateWidgetConfig("quick-launcher", {
          columns: 2,
          items: [{ label: "Bad", href: badHref }],
        }),
      ).toThrow(ValidationError);
    }

    expect(
      validateWidgetConfig("quick-launcher", {
        columns: 2,
        items: [
          { label: "Finanzas", href: "/finanzas" },
          { label: "Docs", href: "https://example.com" },
        ],
      }),
    ).toEqual({
      columns: 2,
      items: [
        { label: "Finanzas", href: "/finanzas" },
        { label: "Docs", href: "https://example.com" },
      ],
    });
  });

  it("validateWidgetInstanceInput valida tamaño permitido, apariencia y rechaza claves extra (400)", () => {
    const valid = validateWidgetInstanceInput({
      type: "clock",
      size: "M",
      config: { format24h: true, showSeconds: true, showDate: false, timezone: "Europe/Madrid" },
      hidden: false,
      appearance: { variant: "strong", showHeader: false },
    });
    expect(valid).toEqual({
      type: "clock",
      size: "M",
      config: { format24h: true, showSeconds: true, showDate: false, timezone: "Europe/Madrid" },
      hidden: false,
      appearance: { variant: "strong", accent: null, showHeader: false },
    });

    // clock solo permite S y M; XL debe devolver 400
    expect(() => validateWidgetInstanceInput({ type: "clock", size: "XL" })).toThrow(
      ValidationError,
    );
    expect(() => resolveWidgetDimensions("clock", "XL", "lg")).toThrow(ValidationError);
    expect(() => resolveWidgetDimensions("clock", "S", "xs" as never)).toThrow(ValidationError);
    expect(() => validateWidgetInstanceInput({ type: " clock" })).toThrow(ValidationError);

    // clave extra en el envoltorio → 400
    expect(() => validateWidgetInstanceInput({ type: "clock", userId: "spoofed" })).toThrow(
      ValidationError,
    );

    // apariencia inválida → 400
    expect(() =>
      validateWidgetInstanceInput({ type: "clock", appearance: { variant: "neon" } }),
    ).toThrow(ValidationError);
  });

  it("getDefaultWidgetConfig devuelve copia aislada para restaurar configuración", () => {
    const copy = getDefaultWidgetConfig("quick-launcher") as { items: unknown[] };
    copy.items.push({ label: "Test", href: "/inicio" });
    const fresh = getDefaultWidgetConfig("quick-launcher") as { items: unknown[] };
    expect(fresh.items).toEqual([]);
  });
});
