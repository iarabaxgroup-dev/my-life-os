// Criterio único de las mutaciones JSON de la API (F1-06).
// Lo usan el middleware (Edge) y los route handlers (Node). No importa Node.
// No decide la IP ni lee el sello del socket: X-Forwarded-Host no es autoridad.
// El proxy de confianza tiene que conservar el Host de APP_URL (D-023 sigue siendo solo la IP).
import { normalizePath } from "@/server/auth/route-policy";

/** Cabecera obligatoria en mutaciones (API_SPEC: `X-Requested-With: myos`). */
export const REQUESTED_WITH = "myos";

export const MUTATION_FORBIDDEN_MESSAGE = "Petición no permitida";
export const MUTATION_JSON_MESSAGE = "Esta operación solo acepta JSON";

/**
 * Mutaciones JSON que ya existen. El 415 no se aplica a `POST /files` (multipart,
 * todavía sin ruta) ni a las acciones de servidor: no son estos endpoints.
 * Una mutación JSON nueva tiene que entrar aquí y en el handler, los dos sitios.
 */
const JSON_API_MUTATIONS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/logout",
]);

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isGuardedApiMutation(pathname: string, method: string): boolean {
  if (!MUTATION_METHODS.has(method.toUpperCase())) return false;
  return JSON_API_MUTATIONS.has(normalizePath(pathname));
}

/** `application/json` con o sin parámetros (charset). Otro media type, no. */
export function isJsonContentType(value: string | null): boolean {
  if (!value) return false;
  const media = value.split(";", 1)[0]?.trim().toLowerCase();
  return media === "application/json";
}

/**
 * Origin exacto de `APP_URL` y `X-Requested-With: myos`.
 * La comparación del Origin es de cadena: otro host, esquema o puerto no vale.
 */
export function exactOriginAndRequestedWith(headers: Headers, appUrl: string): boolean {
  let expected: string;
  try {
    expected = new URL(appUrl).origin;
  } catch {
    return false;
  }
  return headers.get("origin") === expected && headers.get("x-requested-with") === REQUESTED_WITH;
}

/** El Host tiene que ser el de `APP_URL`. No se consulta `X-Forwarded-Host` ni `X-Forwarded-Proto`. */
export function exactHost(headers: Headers, appUrl: string): boolean {
  let expected: string;
  try {
    expected = new URL(appUrl).host;
  } catch {
    return false;
  }
  const host = headers.get("host");
  return host !== null && host === expected;
}

export type MutationVerdict =
  | { ok: true }
  | {
      ok: false;
      status: 403;
      code: "FORBIDDEN";
      message: typeof MUTATION_FORBIDDEN_MESSAGE;
    }
  | {
      ok: false;
      status: 415;
      code: "UNSUPPORTED_MEDIA_TYPE";
      message: typeof MUTATION_JSON_MESSAGE;
    };

/**
 * Orden: Origin y X-Requested-With, luego Host, luego Content-Type.
 * Un 403 no llega al 415. No lee el cuerpo y no tiene efecto de negocio.
 */
export function evaluateApiMutation(headers: Headers, appUrl: string): MutationVerdict {
  if (!exactOriginAndRequestedWith(headers, appUrl) || !exactHost(headers, appUrl)) {
    return { ok: false, status: 403, code: "FORBIDDEN", message: MUTATION_FORBIDDEN_MESSAGE };
  }
  if (!isJsonContentType(headers.get("content-type"))) {
    return {
      ok: false,
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: MUTATION_JSON_MESSAGE,
    };
  }
  return { ok: true };
}
