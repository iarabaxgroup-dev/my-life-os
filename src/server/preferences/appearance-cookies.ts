import {
  ACCENT_COOKIE,
  APPEARANCE_STYLE_COOKIE,
  REDUCED_TRANSPARENCY_COOKIE,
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

/**
 * Escribe las cookies de apariencia (tema, acento y estilo). «Reducir transparencia»
 * solo se escribe si viene (quien solo cambia la apariencia no la conoce).
 */
export function writeAppearanceCookies(
  sink: CookieSink,
  a: Appearance & { reducedTransparency?: boolean },
): void {
  sink.set(THEME_COOKIE, a.theme, APPEARANCE_COOKIE_OPTIONS);
  sink.set(ACCENT_COOKIE, a.accent, APPEARANCE_COOKIE_OPTIONS);
  sink.set(APPEARANCE_STYLE_COOKIE, a.appearanceStyle, APPEARANCE_COOKIE_OPTIONS);
  if (a.reducedTransparency !== undefined) {
    sink.set(
      REDUCED_TRANSPARENCY_COOKIE,
      a.reducedTransparency ? "1" : "0",
      APPEARANCE_COOKIE_OPTIONS,
    );
  }
}
