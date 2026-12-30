// Constantes de tamaño y plazo de los cuerpos de petición. Sin imports de Node: las usa
// `next.config.ts`, la capa HTTP (`body-deadline.ts`) y `readJsonBody`.

/** Plazo total para recibir un cuerpo (OBS-1). */
export const BODY_READ_TIMEOUT_MS = 10_000;

/** Tope de las mutaciones JSON de la API (API_SPEC: 413 por encima de 16 KB). */
export const DEFAULT_JSON_LIMIT = 16 * 1024;

/**
 * CR63-1: tope global para cualquier otra petición con cuerpo (formularios, acciones de servidor).
 * Next limita las acciones a 1 MB; no hay todavía rutas de subida (F1-13 fijará la suya en
 * `ROUTE_BODY_POLICIES`). También es el valor de `experimental.middlewareClientMaxBodySize`, para
 * que Next no clone en memoria más que esto para el middleware.
 */
export const DEFAULT_BODY_LIMIT = 1024 * 1024;

/**
 * El tope de la capa HTTP cuenta bytes del socket, que en `chunked` incluyen el encuadre de los
 * trozos. Este margen evita cortar un cuerpo legítimo en el límite; el tope exacto lo aplica después
 * `readJsonBody`.
 */
export const BODY_FRAMING_SLACK = 1024;

/** F1-13: tamaño máximo por defecto de un archivo subido (10 MB). */
export const FILE_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

/** F1-13 / OBS-1: tope HTTP de POST /api/v1/files (10 MB + 1 MB de sobrecarga multipart). */
export const FILE_UPLOAD_BODY_LIMIT = 11 * 1024 * 1024;

/** F1-13 / OBS-1: plazo para subidas grandes o lentas (60 s). */
export const FILE_UPLOAD_TIMEOUT_MS = 60_000;
