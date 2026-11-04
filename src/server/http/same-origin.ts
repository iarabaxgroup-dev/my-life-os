import { ForbiddenError } from "@/core/errors";

/** Cabecera obligatoria en mutaciones (API_SPEC: `X-Requested-With: myos`). */
export const REQUESTED_WITH = "myos";

/**
 * Comprobación mínima anti-CSRF de API_SPEC para route handlers mutantes:
 * `Origin` igual al origen de `APP_URL` y `X-Requested-With: myos`.
 * TODO(F1-06): sustituir por el middleware CSRF común.
 * @throws {ForbiddenError} (403) si falta alguna de las dos o no coincide.
 */
export function assertSameOrigin(headers: Headers, appUrl: string): void {
  const origin = headers.get("origin");
  const expected = new URL(appUrl).origin;
  if (origin !== expected || headers.get("x-requested-with") !== REQUESTED_WITH) {
    throw new ForbiddenError("Petición no permitida");
  }
}
