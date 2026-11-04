import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/ui/contrast";
import { ACCENTS, ACCENT_NAMES, THEME_TOKENS, type ResolvedTheme } from "@/ui/tokens";

const TEXT = 4.5; // WCAG 1.4.3 AA texto normal
const UI = 3; // WCAG 1.4.11 componentes / texto grande
const THEMES: ResolvedTheme[] = ["light", "dark"];

describe("contraste AA de los tokens (F1-10)", () => {
  it("contrastRatio coincide con valores de referencia", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  for (const theme of THEMES) {
    const t = THEME_TOKENS[theme];
    // La tarjeta translúcida mezcla surface y bg: se comprueban ambos extremos.
    for (const bgName of ["bg", "surface"] as const) {
      const bg = t[bgName];
      it(`${theme}: texto sobre ${bgName}`, () => {
        expect(contrastRatio(t.fg, bg)).toBeGreaterThanOrEqual(TEXT);
        expect(contrastRatio(t.muted, bg)).toBeGreaterThanOrEqual(TEXT);
        expect(contrastRatio(t.danger, bg)).toBeGreaterThanOrEqual(TEXT);
        expect(contrastRatio(t.success, bg)).toBeGreaterThanOrEqual(TEXT);
      });
      it(`${theme}: bordes de controles sobre ${bgName}`, () => {
        expect(contrastRatio(t.border, bg)).toBeGreaterThanOrEqual(UI);
      });
      for (const name of ACCENT_NAMES) {
        const a = ACCENTS[name][theme];
        it(`${theme}/${name}: acento como texto/enlace y anillo de foco sobre ${bgName}`, () => {
          expect(contrastRatio(a.accent, bg)).toBeGreaterThanOrEqual(TEXT);
        });
      }
    }
    it(`${theme}: texto sobre botón de peligro`, () => {
      expect(contrastRatio(t["on-danger"], t.danger)).toBeGreaterThanOrEqual(TEXT);
    });
    for (const name of ACCENT_NAMES) {
      const a = ACCENTS[name][theme];
      it(`${theme}/${name}: texto sobre acento`, () => {
        expect(contrastRatio(a.onAccent, a.accent)).toBeGreaterThanOrEqual(TEXT);
      });
    }
  }
});

describe("globals.css está sincronizado con tokens.ts", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const block = (selector: string) => {
    const start = css.indexOf(selector);
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf("}", start));
  };
  for (const theme of THEMES) {
    it(`tema ${theme}`, () => {
      const b = block(`[data-theme="${theme}"] {`);
      for (const [k, v] of Object.entries(THEME_TOKENS[theme]))
        expect(b).toContain(`--${k}: ${v};`);
    });
  }
  it("tema system en oscuro usa los tokens dark", () => {
    const b = block(`[data-theme="system"] {`);
    for (const [k, v] of Object.entries(THEME_TOKENS.dark)) expect(b).toContain(`--${k}: ${v};`);
  });
  for (const name of ACCENT_NAMES) {
    it(`acento ${name}`, () => {
      const b = block(`[data-accent="${name}"] {`);
      const a = ACCENTS[name];
      expect(b).toContain(`--accent-light: ${a.light.accent};`);
      expect(b).toContain(`--on-accent-light: ${a.light.onAccent};`);
      expect(b).toContain(`--accent-dark: ${a.dark.accent};`);
      expect(b).toContain(`--on-accent-dark: ${a.dark.onAccent};`);
    });
  }
});
