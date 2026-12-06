import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blend, contrastRatio, hexToRgb } from "@/ui/contrast";
import {
  ACCENTS,
  ACCENT_NAMES,
  GLASS_TOKENS,
  THEME_TOKENS,
  glassTintCss,
  type ResolvedTheme,
} from "@/ui/tokens";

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

// ---------------------------------------------------------------------------
// Liquid Glass (D-039, F1-17)
// ---------------------------------------------------------------------------

/** Peores fondos previsibles detrás del cristal: extremos, una foto oscura y una clara. */
const WORST_BACKDROPS = ["#000000", "#ffffff", "#1a1a2e", "#ffd166", "#808080"];
const LIGHT_BACKDROPS = ["#ffffff", "#ffd166"];

describe("Liquid Glass: contraste AA del texto sobre el tinte (peor fondo)", () => {
  it("blend y hexToRgb coinciden con valores de referencia", () => {
    expect(blend("#ffffff", 0.5, "#000000")).toBe("#808080");
    expect(blend("#123456", 1, "#ffffff")).toBe("#123456");
    expect(blend("#123456", 0, "#ffffff")).toBe("#ffffff");
    expect(hexToRgb("#0b1120")).toEqual([11, 17, 32]);
    expect(() => hexToRgb("rojo")).toThrow();
  });

  for (const theme of THEMES) {
    const t = THEME_TOKENS[theme];
    const g = GLASS_TOKENS[theme];
    for (const [variant, alpha] of [
      ["Regular", g.alpha],
      ["Strong", g.strongAlpha],
    ] as const) {
      for (const backdrop of WORST_BACKDROPS) {
        const mixed = blend(g.tint, alpha, backdrop);
        it(`${theme} ${variant} sobre ${backdrop}: fg y muted ≥ 4,5:1`, () => {
          expect(contrastRatio(t.fg, mixed)).toBeGreaterThanOrEqual(TEXT);
          expect(contrastRatio(t.muted, mixed)).toBeGreaterThanOrEqual(TEXT);
        });
        // Texto de color: siempre en Strong; en Regular, en oscuro y en claro sobre fondos no oscuros.
        const coloredGuaranteed =
          variant === "Strong" || theme === "dark" || LIGHT_BACKDROPS.includes(backdrop);
        if (coloredGuaranteed) {
          it(`${theme} ${variant} sobre ${backdrop}: danger, success y acentos como texto ≥ 4,5:1`, () => {
            expect(contrastRatio(t.danger, mixed)).toBeGreaterThanOrEqual(TEXT);
            expect(contrastRatio(t.success, mixed)).toBeGreaterThanOrEqual(TEXT);
            for (const name of ACCENT_NAMES) {
              expect(
                contrastRatio(ACCENTS[name][theme].accent, mixed),
                name,
              ).toBeGreaterThanOrEqual(TEXT);
            }
          });
        }
      }
    }
    it(`${theme}: Strong es más opaco que Regular y ninguno es opaco del todo`, () => {
      expect(g.strongAlpha).toBeGreaterThan(g.alpha);
      expect(g.strongAlpha).toBeLessThan(1);
    });
  }
});

describe("globals.css: Liquid Glass sincronizado con tokens.ts y con las reglas de seguridad", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const blockOf = (selector: string) => {
    const start = css.indexOf(selector);
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf("}", start));
  };

  for (const theme of THEMES) {
    it(`tinte ${theme}`, () => {
      const sel =
        theme === "light"
          ? ':where([data-appearance-style="liquid-glass"]) {'
          : '[data-appearance-style="liquid-glass"][data-theme="dark"] {';
      const b = blockOf(sel);
      expect(b).toContain(`--glass-tint: ${glassTintCss(theme)};`);
      expect(b).toContain(`--glass-tint-strong: ${glassTintCss(theme, true)};`);
    });
  }
  it("tema system en oscuro usa el tinte dark", () => {
    const b = blockOf('[data-appearance-style="liquid-glass"][data-theme="system"] {');
    expect(b).toContain(`--glass-tint: ${glassTintCss("dark")};`);
    expect(b).toContain(`--glass-tint-strong: ${glassTintCss("dark", true)};`);
  });

  it("el blur lleva prefijo -webkit- (Safari) y va dentro de @supports", () => {
    const supports = css.slice(css.indexOf("@supports ((-webkit-backdrop-filter"));
    expect(supports).toContain("-webkit-backdrop-filter: blur(var(--glass-blur))");
    // Todo backdrop-filter con valor de cristal está dentro del @supports (sin él, opaco).
    const before = css.slice(0, css.indexOf("@supports ((-webkit-backdrop-filter"));
    expect(before).not.toMatch(/backdrop-filter:\s*blur/);
    // El prefijo precede siempre a la propiedad estándar.
    for (const m of css.matchAll(/(?<!-webkit-)backdrop-filter:\s*blur[^;]*;/g)) {
      expect(css.slice(Math.max(0, m.index - 120), m.index)).toContain("-webkit-backdrop-filter");
    }
  });

  it("se apaga con consultas positivas: sin `not` sobre características que Safari no conoce", () => {
    expect(css).toContain("@media (prefers-reduced-transparency: reduce)");
    expect(css).toContain("@media (prefers-contrast: more)");
    expect(css).toContain("@media (forced-colors: active)");
    expect(css).toContain('[data-reduced-transparency="true"] .glass-surface');
    expect(css).not.toMatch(/@media[^{]*not[^{]*prefers-reduced-transparency/);
    expect(css).not.toMatch(/@media[^{]*not[^{]*prefers-contrast/);
  });

  it("no anima backdrop-filter y no usa estilos incompatibles con la CSP", () => {
    expect(css).not.toMatch(/transition[^;]*backdrop-filter/);
    expect(css).not.toMatch(/@import\s+url\(/);
    expect(css).not.toMatch(/url\(\s*["']?https?:/);
  });
});
