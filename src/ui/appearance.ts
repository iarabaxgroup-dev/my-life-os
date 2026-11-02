import {
  DEFAULT_ACCENT,
  DEFAULT_THEME,
  isAccent,
  isTheme,
  type AccentName,
  type ThemePreference,
} from "./tokens";

export const THEME_COOKIE = "mlos-theme";
export const ACCENT_COOKIE = "mlos-accent";

export interface Appearance {
  theme: ThemePreference;
  accent: AccentName;
}

/** Lee cookies no confiables y cae a los valores por defecto si no son válidas. */
export function parseAppearance(theme: unknown, accent: unknown): Appearance {
  return {
    theme: isTheme(theme) ? theme : DEFAULT_THEME,
    accent: isAccent(accent) ? accent : DEFAULT_ACCENT,
  };
}
