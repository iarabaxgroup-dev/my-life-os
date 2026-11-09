/**
 * Cabeceras de seguridad.
 * La CSP con nonce la pone el middleware en cada petición: el valor no viene del cliente.
 * `script-src` no lleva `unsafe-inline`. Next 15 lee el nonce del `script-src` de la CSP
 * de la petición y lo copia en sus scripts.
 * `style-src` se queda en `'self' 'unsafe-inline'`, sin nonce: un atributo `style` no
 * puede llevar nonce y, si la directiva tuviera nonce, el navegador ignoraría
 * `unsafe-inline`. Next en desarrollo aplica estilos en línea (medido en Chromium).
 * `unsafe-eval` y `ws:` solo en desarrollo (HMR). El resto de directivas no se abre.
 */

const BASE_HEADERS: ReadonlyArray<{ key: string; value: string }> = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** Un año. Sin includeSubDomains ni preload: no están decididos. Solo si APP_URL es https. */
export const HSTS_VALUE = "max-age=31536000";

export function baseSecurityHeaders(): { key: string; value: string }[] {
  return BASE_HEADERS.map((header) => ({ key: header.key, value: header.value }));
}

/** 16 bytes. El alfabeto es el que Next acepta en el nonce (`A-Za-z0-9+/_-`). */
export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function buildCsp(isDev: boolean, nonce: string): string {
  if (!/^[A-Za-z0-9+/_-]{16,128}$/.test(nonce)) {
    throw new Error("El nonce de la CSP no es válido");
  }
  const scriptSrc = ["'self'", `'nonce-${nonce}'`];
  if (isDev) scriptSrc.push("'unsafe-eval'");
  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    isDev ? "connect-src 'self' ws:" : "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function contentSecurityPolicy(
  isDev: boolean,
  nonce: string,
): {
  key: string;
  value: string;
} {
  return { key: "Content-Security-Policy", value: buildCsp(isDev, nonce) };
}
