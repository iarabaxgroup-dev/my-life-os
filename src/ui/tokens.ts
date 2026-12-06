/**
 * Tokens del design system (F1-10). Fuente única de verdad: `globals.css` debe
 * declarar exactamente estos valores (lo comprueba tests/unit/design-tokens.test.ts).
 */
export const THEMES = ["dark", "light", "system"] as const;
export type ThemePreference = (typeof THEMES)[number];
export type ResolvedTheme = Exclude<ThemePreference, "system">;

export interface ThemeTokens {
  bg: string;
  surface: string;
  fg: string;
  muted: string;
  border: string;
  danger: string;
  "on-danger": string;
  success: string;
}

export const THEME_TOKENS: Record<ResolvedTheme, ThemeTokens> = {
  light: {
    bg: "#f5f7fb",
    surface: "#ffffff",
    fg: "#0f172a",
    muted: "#475569",
    border: "#64748b",
    danger: "#b91c1c",
    "on-danger": "#ffffff",
    success: "#047857",
  },
  dark: {
    bg: "#0b1120",
    surface: "#131c33",
    fg: "#e2e8f0",
    muted: "#94a3b8",
    border: "#64748b",
    danger: "#f87171",
    "on-danger": "#0b1120",
    success: "#34d399",
  },
};

export interface AccentTokens {
  label: string;
  /** Color base (referencia). En `UserPreference.accentColor` se guarda la CLAVE, no este hex. */
  hex: string;
  light: { accent: string; onAccent: string };
  dark: { accent: string; onAccent: string };
}

/** Acentos ofrecidos. Solo estos valores se aceptan en servidor (lista cerrada → AA garantizado). */
export const ACCENTS = {
  indigo: {
    label: "Índigo",
    hex: "#4f46e5",
    light: { accent: "#4f46e5", onAccent: "#ffffff" },
    dark: { accent: "#a5b4fc", onAccent: "#0b1120" },
  },
  blue: {
    label: "Azul",
    hex: "#2563eb",
    light: { accent: "#2563eb", onAccent: "#ffffff" },
    dark: { accent: "#93c5fd", onAccent: "#0b1120" },
  },
  violet: {
    label: "Violeta",
    hex: "#7c3aed",
    light: { accent: "#7c3aed", onAccent: "#ffffff" },
    dark: { accent: "#c4b5fd", onAccent: "#0b1120" },
  },
  emerald: {
    label: "Esmeralda",
    hex: "#047857",
    light: { accent: "#047857", onAccent: "#ffffff" },
    dark: { accent: "#6ee7b7", onAccent: "#0b1120" },
  },
  rose: {
    label: "Rosa",
    hex: "#be123c",
    light: { accent: "#be123c", onAccent: "#ffffff" },
    dark: { accent: "#fda4af", onAccent: "#0b1120" },
  },
  amber: {
    label: "Ámbar",
    hex: "#b45309",
    light: { accent: "#b45309", onAccent: "#ffffff" },
    dark: { accent: "#fcd34d", onAccent: "#0b1120" },
  },
} as const satisfies Record<string, AccentTokens>;

export type AccentName = keyof typeof ACCENTS;
export const ACCENT_NAMES = Object.keys(ACCENTS) as AccentName[];
/** Claves válidas de acento como tupla no vacía (para `z.enum`). Debe coincidir con el CHECK de BD. */
export const ACCENT_KEYS = ACCENT_NAMES as [AccentName, ...AccentName[]];
export const DEFAULT_THEME: ThemePreference = "system";
export const DEFAULT_ACCENT: AccentName = "indigo";

/** Estilos de apariencia (D-039). Debe coincidir con el enum `AppearanceStyle` de Prisma. */
export const APPEARANCE_STYLES = ["standard", "liquidGlass"] as const;
export type AppearanceStyle = (typeof APPEARANCE_STYLES)[number];
export const DEFAULT_APPEARANCE_STYLE: AppearanceStyle = "standard";

/** Valor de `data-appearance-style` en `<html>`: kebab-case en HTML, camelCase en TS (D-039). */
export function appearanceStyleAttr(style: AppearanceStyle): "standard" | "liquid-glass" {
  return style === "liquidGlass" ? "liquid-glass" : "standard";
}

export function isTheme(v: unknown): v is ThemePreference {
  return typeof v === "string" && (THEMES as readonly string[]).includes(v);
}
export function isAccent(v: unknown): v is AccentName {
  return typeof v === "string" && Object.hasOwn(ACCENTS, v);
}
