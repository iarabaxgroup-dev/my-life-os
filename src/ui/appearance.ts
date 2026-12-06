import { z } from "zod";
import {
  ACCENT_KEYS,
  APPEARANCE_STYLES,
  DEFAULT_ACCENT,
  DEFAULT_APPEARANCE_STYLE,
  DEFAULT_THEME,
  THEMES,
  type AccentName,
  type AppearanceStyle,
  type ThemePreference,
} from "./tokens";

export const THEME_COOKIE = "mlos-theme";
export const ACCENT_COOKIE = "mlos-accent";
/** D-039. Caché del estilo para pintarlo en servidor; la fuente con sesión es la BD (F1-12). */
export const APPEARANCE_STYLE_COOKIE = "mlos-appearance-style";
/** D-039. Caché de «Reducir transparencia» (`1` activo); la fuente con sesión es la BD. */
export const REDUCED_TRANSPARENCY_COOKIE = "mlos-reduced-transparency";

/** Valor de la cookie → booleano. Cualquier cosa distinta de `1` es `false`. */
export function parseReducedTransparency(raw: unknown): boolean {
  return raw === "1";
}

export interface Appearance {
  theme: ThemePreference;
  accent: AccentName;
  appearanceStyle: AppearanceStyle;
}

/** Tema: solo light | dark | system. */
export const themeSchema = z.enum(THEMES);
/** Acento: solo las claves de `ACCENTS` (nunca un hex libre). */
export const accentSchema = z.enum(ACCENT_KEYS);
/** Estilo: solo `standard` | `liquidGlass` (D-039). */
export const appearanceStyleSchema = z.enum(APPEARANCE_STYLES);
/**
 * Entrada de `setAppearance`. El estilo es opcional para que el `ThemeSwitcher` de F1-10
 * (que manda tema y acento) siga valiendo; si falta, no se cambia. Claves extra → error.
 */
export const appearanceSchema = z
  .object({
    theme: themeSchema,
    accent: accentSchema,
    appearanceStyle: appearanceStyleSchema.optional(),
    /** «Reducir transparencia» (D-039). Opcional por la misma razón que el estilo. */
    reducedTransparency: z.boolean().optional(),
  })
  .strict();
export type AppearanceInput = z.infer<typeof appearanceSchema>;

/** Lee un estilo no confiable (cookie o BD) y cae a `standard` si no es válido. */
export function parseAppearanceStyle(style: unknown): AppearanceStyle {
  const s = appearanceStyleSchema.safeParse(style);
  return s.success ? s.data : DEFAULT_APPEARANCE_STYLE;
}

/** Lee cookies (o valores de BD) no confiables y cae a los valores por defecto si no son válidas. */
export function parseAppearance(theme: unknown, accent: unknown, style?: unknown): Appearance {
  const t = themeSchema.safeParse(theme);
  const a = accentSchema.safeParse(accent);
  return {
    theme: t.success ? t.data : DEFAULT_THEME,
    accent: a.success ? a.data : DEFAULT_ACCENT,
    appearanceStyle: parseAppearanceStyle(style),
  };
}
