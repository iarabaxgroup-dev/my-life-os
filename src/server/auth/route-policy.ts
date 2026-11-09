// Clasificación de rutas (F1-05). El middleware de Next 15 es Edge y no puede
// usar Prisma: aquí solo se decide con la forma del token. La sesión se comprueba
// en Node (`/acceso-interno` y `readSession`).
import { isSessionToken } from "./session-cookie";

/** Páginas que no enseñan datos de una cuenta. `/dev/ui` sigue siendo el catálogo de F1-10. */
const PUBLIC_PAGES = new Set(["/", "/login", "/register", "/dev/ui"]);
/** Login, registro y logout no exigen sesión. Logout sin cookie ya es 204. */
const PUBLIC_API = new Set(["/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/logout"]);

/** Puerta Node. No es un endpoint de producto: no devuelve datos de cuenta. */
export const ACCESS_GATE_PATH = "/acceso-interno";

export type RouteSurface = "page" | "api";

export type EdgeDecision =
  | { kind: "next" }
  | { kind: "deny"; surface: RouteSurface }
  | { kind: "verify"; surface: RouteSurface; pathname: string };

export function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname;
}

export function pathSurface(pathname: string): RouteSurface {
  return normalizePath(pathname).startsWith("/api/") ? "api" : "page";
}

/**
 * `next`: pública, estática, o la puerta Node (para no reescribirla en bucle).
 * `deny`: privada y el token ni siquiera tiene forma de cookie de sesión.
 * `verify`: la forma es válida; Node tiene que leer la fila.
 */
export function edgeDecision(pathname: string, token: string | null): EdgeDecision {
  const path = normalizePath(pathname);
  if (
    path === ACCESS_GATE_PATH ||
    path === "/favicon.ico" ||
    path.startsWith("/_next/") ||
    PUBLIC_PAGES.has(path) ||
    PUBLIC_API.has(path)
  ) {
    return { kind: "next" };
  }
  const surface = path.startsWith("/api/") ? "api" : "page";
  if (!token || !isSessionToken(token)) return { kind: "deny", surface };
  return { kind: "verify", surface, pathname: path.slice(0, 512) };
}
