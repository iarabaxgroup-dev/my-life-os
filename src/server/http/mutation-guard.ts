// Criterio común de F1-06. Lo usan el middleware (Edge) y los handlers (Node).
// La API JSON exige además X-Requested-With y Content-Type.
// La acción nativa solo exige Origin y Host, antes de mutar. No importa Node.
// X-Forwarded-Host no es autoridad. Next-Action no autoriza.
// El proxy de confianza tiene que conservar el Host de APP_URL (D-023 sigue siendo solo la IP).
import {
  isAdminInvitationDetailApiPath,
  isDesktopDetailApiPath,
  isNotificationReadApiPath,
  isSessionDetailApiPath,
  isCategoryDetailApiPath,
  isNoteDetailApiPath,
  isProjectDetailApiPath,
  isTagDetailApiPath,
  isTaskDetailApiPath,
  isReminderDetailApiPath,
  isCalendarEventDetailApiPath,
  isGoalDetailApiPath,
  isHabitDetailApiPath,
  isTemplateDetailApiPath,
  isWidgetDetailApiPath,
  normalizePath,
} from "@/server/auth/route-policy";

/** Cabecera obligatoria en mutaciones (API_SPEC: `X-Requested-With: myos`). */
export const REQUESTED_WITH = "myos";

export const MUTATION_FORBIDDEN_MESSAGE = "Petición no permitida";
export const MUTATION_JSON_MESSAGE = "Esta operación solo acepta JSON";
export const MUTATION_MULTIPART_MESSAGE = "Esta operación solo acepta multipart/form-data";

/**
 * Mutaciones JSON que ya existen. El 415 no se aplica a `POST /files` (multipart,
 * todavía sin ruta) ni a las acciones de servidor: no son estos endpoints.
 * Una mutación JSON nueva tiene que entrar aquí y en el handler, los dos sitios.
 */
const JSON_API_MUTATIONS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/logout",
  "/api/v1/preferences",
  "/api/v1/auth/recover",
  "/api/v1/auth/recovery-codes",
  "/api/v1/auth/me",
  "/api/v1/auth/password",
  "/api/v1/auth/sessions",
  "/api/v1/admin/invitations",
  "/api/v1/desktops",
  "/api/v1/desktops/reorder",
  "/api/v1/templates",
  "/api/v1/notes",
  "/api/v1/categories",
  "/api/v1/tags",
  "/api/v1/projects",
  "/api/v1/tasks",
  "/api/v1/reminders",
  "/api/v1/calendar/events",
  "/api/v1/goals",
  "/api/v1/habits",
  "/api/v1/notifications/read-all",
  "/api/v1/notifications/preferences",
]);

const MULTIPART_API_MUTATIONS = new Set(["/api/v1/files"]);

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isGuardedApiMutation(pathname: string, method: string): boolean {
  if (!MUTATION_METHODS.has(method.toUpperCase())) return false;
  const path = normalizePath(pathname);
  return (
    JSON_API_MUTATIONS.has(path) ||
    isSessionDetailApiPath(path) ||
    isAdminInvitationDetailApiPath(path) ||
    isDesktopDetailApiPath(path) ||
    isNotificationReadApiPath(path) ||
    isWidgetDetailApiPath(path) ||
    isTemplateDetailApiPath(path) ||
    isNoteDetailApiPath(path) ||
    isCategoryDetailApiPath(path) ||
    isTagDetailApiPath(path) ||
    isProjectDetailApiPath(path) ||
    isTaskDetailApiPath(path) ||
    isReminderDetailApiPath(path) ||
    isCalendarEventDetailApiPath(path) ||
    isHabitDetailApiPath(path) ||
    isGoalDetailApiPath(path)
  );
}

/** `application/json` con o sin parámetros (charset). Otro media type, no. */
export function isMultipartApiMutation(pathname: string, method: string): boolean {
  if (method.toUpperCase() !== "POST") return false;
  return MULTIPART_API_MUTATIONS.has(normalizePath(pathname));
}

export function isJsonContentType(value: string | null): boolean {
  if (!value) return false;
  const media = value.split(";", 1)[0]?.trim().toLowerCase();
  return media === "application/json";
}

export function isMultipartContentType(value: string | null): boolean {
  if (!value) return false;
  const media = value.split(";", 1)[0]?.trim().toLowerCase();
  return media === "multipart/form-data";
}

/** Lo mínimo que leen estas comprobaciones. Vale para `Headers` y para `ReadonlyHeaders`. */
export type HeaderSource = { get(name: string): string | null };

/**
 * Origin exacto de `APP_URL`. Ausente, `null`, ajeno o malformado no coinciden.
 * La comparación es de cadena: otro host, esquema o puerto no vale.
 */
export function exactOrigin(headers: HeaderSource, appUrl: string): boolean {
  let expected: string;
  try {
    expected = new URL(appUrl).origin;
  } catch {
    return false;
  }
  const origin = headers.get("origin");
  return origin !== null && origin === expected;
}

/**
 * Origin exacto de `APP_URL` y `X-Requested-With: myos`.
 * `Next-Action` no entra en esta cuenta.
 */
export function exactOriginAndRequestedWith(headers: HeaderSource, appUrl: string): boolean {
  return exactOrigin(headers, appUrl) && headers.get("x-requested-with") === REQUESTED_WITH;
}

/** El Host tiene que ser el de `APP_URL`. No se consulta `X-Forwarded-Host` ni `X-Forwarded-Proto`. */
export function exactHost(headers: HeaderSource, appUrl: string): boolean {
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
      message: typeof MUTATION_JSON_MESSAGE | typeof MUTATION_MULTIPART_MESSAGE;
    };

const FORBIDDEN: MutationVerdict = {
  ok: false,
  status: 403,
  code: "FORBIDDEN",
  message: MUTATION_FORBIDDEN_MESSAGE,
};

/**
 * Origin exacto y Host de `APP_URL`. No exige JSON ni `X-Requested-With`.
 * No lee `Next-Action` ni `X-Forwarded-*`: esas cabeceras no autorizan.
 */
export function evaluateActionMutation(headers: HeaderSource, appUrl: string): MutationVerdict {
  if (!exactOrigin(headers, appUrl) || !exactHost(headers, appUrl)) return FORBIDDEN;
  return { ok: true };
}

/**
 * POST con el protocolo nativo de una acción de Next.
 * El header solo elige el contrato (no el JSON de la API). No autoriza la petición:
 * la autorización es `evaluateActionMutation`. Un id vacío o un GET no cuentan.
 * En una ruta JSON de la API manda el contrato de la API, aunque este header venga.
 */
export function usesNativeActionProtocol(method: string, headers: HeaderSource): boolean {
  if (method.toUpperCase() !== "POST") return false;
  const id = headers.get("next-action");
  return id !== null && id.trim() !== "";
}

/**
 * Orden: Origin y X-Requested-With, luego Host, luego Content-Type.
 * Un 403 no llega al 415. No lee el cuerpo y no tiene efecto de negocio.
 * `Next-Action` no salta ninguno de estos pasos.
 */
export function evaluateApiMutation(headers: HeaderSource, appUrl: string): MutationVerdict {
  if (!exactOriginAndRequestedWith(headers, appUrl) || !exactHost(headers, appUrl)) {
    return FORBIDDEN;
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

/** D-036 para rutas multipart (POST /api/v1/files): Origin exacto, Host, X-Requested-With y multipart/form-data. */
export function evaluateMultipartApiMutation(
  headers: HeaderSource,
  appUrl: string,
): MutationVerdict {
  if (!exactOriginAndRequestedWith(headers, appUrl) || !exactHost(headers, appUrl)) {
    return FORBIDDEN;
  }
  if (!isMultipartContentType(headers.get("content-type"))) {
    return {
      ok: false,
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: MUTATION_MULTIPART_MESSAGE,
    };
  }
  return { ok: true };
}
