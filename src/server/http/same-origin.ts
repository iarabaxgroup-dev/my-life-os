import { ForbiddenError, UnsupportedMediaTypeError } from "@/core/errors";
import {
  evaluateActionMutation,
  evaluateApiMutation,
  evaluateMultipartApiMutation,
  exactOriginAndRequestedWith,
  type HeaderSource,
  REQUESTED_WITH,
} from "@/server/http/mutation-guard";

export { REQUESTED_WITH };

/**
 * Origin exacto de `APP_URL` y `X-Requested-With: myos`.
 * El criterio completo (también Host y Content-Type) es `assertApiMutation`.
 * @throws {ForbiddenError} (403) si falta alguna de las dos o no coincide.
 */
export function assertSameOrigin(headers: HeaderSource, appUrl: string): void {
  if (!exactOriginAndRequestedWith(headers, appUrl)) {
    throw new ForbiddenError("Petición no permitida");
  }
}

/**
 * Misma decisión que el middleware, en el handler Node.
 * Si el middleware no llegara a ejecutarse, la mutación sigue sin pasar.
 * @throws {ForbiddenError} 403 si fallan Origin, X-Requested-With o Host.
 * @throws {UnsupportedMediaTypeError} 415 si el Content-Type no es JSON.
 */
export function assertApiMutation(headers: HeaderSource, appUrl: string): void {
  const verdict = evaluateApiMutation(headers, appUrl);
  if (verdict.ok) return;
  if (verdict.status === 415) throw new UnsupportedMediaTypeError(verdict.message);
  throw new ForbiddenError(verdict.message);
}

/**
 * Acciones de servidor, antes de escribir. Mismo Origin y Host que la API.
 * No mira el nombre de la acción ni trata `Next-Action` como permiso.
 * @throws {ForbiddenError} 403 si Origin o Host no son los de `APP_URL`.
 */
export function assertActionMutation(headers: HeaderSource, appUrl: string): void {
  const verdict = evaluateActionMutation(headers, appUrl);
  if (!verdict.ok) throw new ForbiddenError(verdict.message);
}

export function assertMultipartApiMutation(headers: HeaderSource, appUrl: string): void {
  const verdict = evaluateMultipartApiMutation(headers, appUrl);
  if (!verdict.ok) {
    if (verdict.status === 415) throw new UnsupportedMediaTypeError(verdict.message);
    throw new ForbiddenError(verdict.message);
  }
}
