import {
  ACCENT_COOKIE,
  APPEARANCE_STYLE_COOKIE,
  THEME_COOKIE,
  type Appearance,
} from "@/ui/appearance";

const ONE_YEAR = 60 * 60 * 24 * 365;

/** Opciones de las cookies de apariencia. Son caché para pintar sin parpadeo, no autorización. */
export const APPEARANCE_COOKIE_OPTIONS = {
  path: "/",
  maxAge: ONE_YEAR,
  sameSite: "lax" as const,
  httpOnly: true,
};

type CookieSink = {
  set(name: string, value: string, options: typeof APPEARANCE_COOKIE_OPTIONS): unknown;
};

/** Escribe las tres cookies de apariencia (tema, acento y estilo). */
export function writeAppearanceCookies(sink: CookieSink, a: Appearance): void {
  sink.set(THEME_COOKIE, a.theme, APPEARANCE_COOKIE_OPTIONS);
  sink.set(ACCENT_COOKIE, a.accent, APPEARANCE_COOKIE_OPTIONS);
  sink.set(APPEARANCE_STYLE_COOKIE, a.appearanceStyle, APPEARANCE_COOKIE_OPTIONS);
}
