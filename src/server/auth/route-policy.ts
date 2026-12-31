// Clasificación de rutas (F1-05). El middleware de Next 15 es Edge y no puede
// usar Prisma: aquí solo se decide con la forma del token. La sesión se comprueba
// en Node (`/acceso-interno` y `readSession`).
import { isSessionToken } from "./session-cookie";

/** Páginas que no enseñan datos de una cuenta. `/dev/ui` sigue siendo el catálogo de F1-10. */
const PUBLIC_PAGES = new Set(["/", "/login", "/register", "/recuperar", "/dev/ui", "/dev/grid"]);
/** Páginas públicas con formularios sensibles que no deben guardarse en caché (F1-07). */
export const NO_STORE_PUBLIC_PAGES: ReadonlySet<string> = new Set(["/recuperar", "/register"]);
/** Login, registro y logout no exigen sesión. Logout sin cookie ya es 204. */
const PUBLIC_API = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/logout",
  "/api/v1/auth/recover",
]);

/**
 * API privada con handler propio (F1-12). El middleware la deja pasar solo con un
 * token de forma válida y `no-store`; el handler llama a `readSession` (la misma
 * comprobación de la puerta, D-034) antes de leer o escribir nada. Comparación exacta.
 */
export const PRIVATE_API: ReadonlySet<string> = new Set([
  "/api/v1/preferences",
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
  "/api/v1/files",
  "/api/v1/notifications",
  "/api/v1/notifications/read-all",
  "/api/v1/notifications/preferences",
]);

const SESSION_DETAIL_API_RE = /^\/api\/v1\/auth\/sessions\/[0-9a-f-]{1,64}$/i;
const ADMIN_INVITATION_DETAIL_API_RE = /^\/api\/v1\/admin\/invitations\/[0-9a-f-]{1,64}$/i;
const DESKTOP_DETAIL_API_RE =
  /^\/api\/v1\/desktops\/[0-9a-f-]{1,64}(\/(duplicate|layout|widgets|snapshots))?$/i;
const DESKTOP_SNAPSHOT_RESTORE_API_RE =
  /^\/api\/v1\/desktops\/[0-9a-f-]{1,64}\/snapshots\/[0-9a-f-]{1,64}\/restore$/i;
const TEMPLATE_DETAIL_API_RE = /^\/api\/v1\/templates\/[0-9a-f-]{1,64}(\/apply)?$/i;
const NOTE_DETAIL_API_RE = /^\/api\/v1\/notes\/[0-9a-f-]{1,64}$/i;
const CATEGORY_DETAIL_API_RE = /^\/api\/v1\/categories\/[0-9a-f-]{1,64}$/i;
const TAG_DETAIL_API_RE = /^\/api\/v1\/tags\/[0-9a-f-]{1,64}$/i;
const PROJECT_DETAIL_API_RE = /^\/api\/v1\/projects\/[0-9a-f-]{1,64}$/i;
const TASK_DETAIL_API_RE = /^\/api\/v1\/tasks\/[0-9a-f-]{1,64}$/i;
const REMINDER_DETAIL_API_RE = /^\/api\/v1\/reminders\/[0-9a-f-]{1,64}$/i;
const CALENDAR_EVENT_DETAIL_API_RE = /^\/api\/v1\/calendar\/events\/[0-9a-f-]{1,64}$/i;
const HABIT_DETAIL_API_RE = /^\/api\/v1\/habits\/[0-9a-f-]{1,64}$/i;
const HABIT_LOGS_API_RE = /^\/api\/v1\/habits\/[0-9a-f-]{1,64}\/logs$/i;
const GOAL_DETAIL_API_RE = /^\/api\/v1\/goals\/[0-9a-f-]{1,64}$/i;
const GOAL_LINKS_API_RE = /^\/api\/v1\/goals\/[0-9a-f-]{1,64}\/links$/i;
const GOAL_LINK_DETAIL_API_RE = /^\/api\/v1\/goals\/[0-9a-f-]{1,64}\/links\/[0-9a-f-]{1,64}$/i;
const WIDGET_DETAIL_API_RE = /^\/api\/v1\/widgets\/[0-9a-f-]{1,64}(\/reset)?$/i;
const FILE_DETAIL_API_RE = /^\/api\/v1\/files\/[0-9a-f-]{1,64}$/i;
const NOTIFICATION_READ_API_RE = /^\/api\/v1\/notifications\/[0-9a-f-]{1,64}\/read$/i;

/** Segmento exacto `/api/v1/auth/sessions/:id` (sin subrutas ni traversal, F1-08). */
export function isSessionDetailApiPath(pathname: string): boolean {
  return SESSION_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/admin/invitations/:id` (sin subrutas ni traversal, F1-09). */
export function isAdminInvitationDetailApiPath(pathname: string): boolean {
  return ADMIN_INVITATION_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/desktops/:id` y subrutas (`duplicate`, `layout`, `widgets`, F2-02/F2-04). */
export function isDesktopDetailApiPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return DESKTOP_DETAIL_API_RE.test(path) || DESKTOP_SNAPSHOT_RESTORE_API_RE.test(path);
}

/** Segmento exacto `/api/v1/templates/:id` o `/api/v1/templates/:id/apply` (F2-10). */
export function isTemplateDetailApiPath(pathname: string): boolean {
  return TEMPLATE_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/notes/:id` (F2-11). */
export function isNoteDetailApiPath(pathname: string): boolean {
  return NOTE_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/categories/:id` (F3-01). */
export function isCategoryDetailApiPath(pathname: string): boolean {
  return CATEGORY_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/tags/:id` (F3-01). */
export function isTagDetailApiPath(pathname: string): boolean {
  return TAG_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/projects/:id` (F3-01). */
export function isProjectDetailApiPath(pathname: string): boolean {
  return PROJECT_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/tasks/:id` (F3-02). */
export function isTaskDetailApiPath(pathname: string): boolean {
  return TASK_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/reminders/:id` (F3-03). */
export function isReminderDetailApiPath(pathname: string): boolean {
  return REMINDER_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/calendar/events/:id` (F3-04). */
export function isCalendarEventDetailApiPath(pathname: string): boolean {
  return CALENDAR_EVENT_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/habits/:id` o `/api/v1/habits/:id/logs` (F3-05). */
export function isHabitDetailApiPath(pathname: string): boolean {
  const p = normalizePath(pathname);
  return HABIT_DETAIL_API_RE.test(p) || HABIT_LOGS_API_RE.test(p);
}

/** Segmento exacto `/api/v1/goals/:id`, `/api/v1/goals/:id/links` o `/api/v1/goals/:id/links/:linkId` (F3-06). */
export function isGoalDetailApiPath(pathname: string): boolean {
  const p = normalizePath(pathname);
  return GOAL_DETAIL_API_RE.test(p) || GOAL_LINKS_API_RE.test(p) || GOAL_LINK_DETAIL_API_RE.test(p);
}

/** Segmento exacto `/api/v1/widgets/:id` o `/api/v1/widgets/:id/reset` (sin traversal, F2-04). */
export function isWidgetDetailApiPath(pathname: string): boolean {
  return WIDGET_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/files/:id` (sin subrutas ni traversal, F1-13). */
export function isFileDetailApiPath(pathname: string): boolean {
  return FILE_DETAIL_API_RE.test(normalizePath(pathname));
}

/** Segmento exacto `/api/v1/notifications/:id/read` (sin subrutas ni traversal, F1-14). */
export function isNotificationReadApiPath(pathname: string): boolean {
  return NOTIFICATION_READ_API_RE.test(normalizePath(pathname));
}

export function isPrivateApiPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return (
    PRIVATE_API.has(path) ||
    isSessionDetailApiPath(path) ||
    isAdminInvitationDetailApiPath(path) ||
    isDesktopDetailApiPath(path) ||
    isFileDetailApiPath(path) ||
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

/**
 * Páginas del app shell (F1-11, D-037). Son privadas: no están en `PUBLIC_PAGES`.
 * La comparación es exacta y distingue mayúsculas; `/Inicio`, `/inicio/..` o
 * `/%69nicio` no son estas rutas y siguen el camino privado normal (puerta Node).
 */
export const SHELL_PAGES: ReadonlySet<string> = new Set([
  "/inicio",
  "/finanzas",
  "/escritorios",
  "/segundo-cerebro",
  "/mas",
  "/favoritos",
  "/configuracion",
  "/organizacion",
]);

/** Las páginas del shell son personales: ninguna caché compartida las guarda (requisito 3 de CR). */
export const SHELL_CACHE_CONTROL = "private, no-store";

/** Destino fijo tras el login y el registro (D-037, requisito 4 de CR). Sin `next` ni `returnTo`. */
export const POST_LOGIN_PATH = "/inicio";

/** Puerta Node. No es un endpoint de producto: no devuelve datos de cuenta. */
export const ACCESS_GATE_PATH = "/acceso-interno";

export type RouteSurface = "page" | "api";

export type EdgeDecision =
  | { kind: "next" }
  | { kind: "deny"; surface: RouteSurface }
  | { kind: "api"; pathname: string }
  | { kind: "shell"; pathname: string }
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
 * `api`: API privada de `PRIVATE_API` con token de forma válida; su handler lee la sesión.
 * `shell`: página del app shell con token de forma válida. Pasa a la página, cuyo
 * layout llama a `readSession` (la misma comprobación de la puerta, D-034) antes de
 * pintar nada; sin sesión vigente redirige a `/login`.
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
  if (isPrivateApiPath(path)) return { kind: "api", pathname: path };
  if (SHELL_PAGES.has(path)) return { kind: "shell", pathname: path };
  return { kind: "verify", surface, pathname: path.slice(0, 512) };
}
