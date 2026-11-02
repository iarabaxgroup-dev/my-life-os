import { z } from "zod";
import {
  ACCENT_KEYS,
  DEFAULT_ACCENT,
  DEFAULT_THEME,
  THEMES,
  type AccentName,
  type ThemePreference,
} from "./tokens";

export const THEME_COOKIE = "mlos-theme";
export const ACCENT_COOKIE = "mlos-accent";

export interface Appearance {
  theme: ThemePreference;
  accent: AccentName;
}

/** Tema: solo light | dark | system. */
export const themeSchema = z.enum(THEMES);
/** Acento: solo las claves de `ACCENTS` (nunca un hex libre). */
export const accentSchema = z.enum(ACCENT_KEYS);
export const appearanceSchema = z.object({ theme: themeSchema, accent: accentSchema }).strict();

/** Lee cookies (o valores de BD) no confiables y cae a los valores por defecto si no son válidas. */
export function parseAppearance(theme: unknown, accent: unknown): Appearance {
  const t = themeSchema.safeParse(theme);
  const a = accentSchema.safeParse(accent);
  return {
    theme: t.success ? t.data : DEFAULT_THEME,
    accent: a.success ? a.data : DEFAULT_ACCENT,
  };
}
