import {
  ACCENT_COOKIE,
  APPEARANCE_STYLE_COOKIE,
  REDUCED_TRANSPARENCY_COOKIE,
  THEME_COOKIE,
  type Appearance,
} from "@/ui/appearance";

const ONE_YEAR = 60 * 60 * 24 * 365;

export const APPEARANCE_COOKIE_NAMES = [
  THEME_COOKIE,
  ACCENT_COOKIE,
  APPEARANCE_STYLE_COOKIE,
  REDUCED_TRANSPARENCY_COOKIE,
] as const;

/**
 * `Secure` solo con HTTPS, igual que la cookie de sesión (CR59-2, D-015).
 * En local, `APP_URL` es `http://127.0.0.1` y no lleva `Secure`; con
 * `LAN_ACCESS` la URL ya es `https://` y sí lo lleva. SameSite=Lax y
 * HttpOnly siempre. Son caché para pintar sin parpadeo, no autorización.
 */
export function appearanceCookieOptions(appUrl: string, maxAge = ONE_YEAR) {
  return {
    path: "/" as const,
    maxAge,
    sameSite: "lax" as const,
    httpOnly: true as const,
    secure: appUrl.startsWith("https://"),
  };
}

export type AppearanceCookieOptions = ReturnType<typeof appearanceCookieOptions>;

type CookieSink = {
  set(name: string, value: string, options: AppearanceCookieOptions): unknown;
};

/**
 * Escribe las cookies de apariencia (tema, acento y estilo). «Reducir transparencia»
 * solo se escribe si viene (quien solo cambia la apariencia no la conoce).
 */
export function writeAppearanceCookies(
  sink: CookieSink,
  a: Appearance & { reducedTransparency?: boolean },
  appUrl: string,
): void {
  const options = appearanceCookieOptions(appUrl);
  sink.set(THEME_COOKIE, a.theme, options);
  sink.set(ACCENT_COOKIE, a.accent, options);
  sink.set(APPEARANCE_STYLE_COOKIE, a.appearanceStyle, options);
  if (a.reducedTransparency !== undefined) {
    sink.set(REDUCED_TRANSPARENCY_COOKIE, a.reducedTransparency ? "1" : "0", options);
  }
}

/** Caduca las 4 cookies de apariencia (CR59-3). Mismos Path/Secure/HttpOnly que al escribir. */
export function clearAppearanceCookies(sink: CookieSink, appUrl: string): void {
  const options = appearanceCookieOptions(appUrl, 0);
  for (const name of APPEARANCE_COOKIE_NAMES) {
    sink.set(name, "", options);
  }
}
