// Cookie de sesión, sin Prisma ni Node crypto, para que el middleware (Edge) pueda leerla.

export const SESSION_COOKIE = "mlos_session";

/** 32 bytes en base64url: 43 caracteres, sin `=` ni `+` ni `/`. */
export function isSessionToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** Lee la cookie de sesión sin registrarla. Un valor mal codificado se ignora. */
export function sessionTokenFromRequest(req: Request): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== SESSION_COOKIE) continue;
    const raw = part.slice(eq + 1).trim();
    if (raw.length > 128) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return null;
    }
  }
  return null;
}
