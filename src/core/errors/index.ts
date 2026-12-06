export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "REQUEST_TIMEOUT"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export interface ErrorBody {
  error: { code: ErrorCode; message: string; details?: unknown };
}

export abstract class AppError extends Error {
  abstract readonly status: number;
  abstract readonly code: ErrorCode;
  /** Datos seguros para el cliente (p. ej. campos inválidos). Nunca secretos. */
  readonly details?: unknown;

  constructor(message: string, options?: { details?: unknown; cause?: unknown }) {
    super(message, { cause: options?.cause });
    this.name = new.target.name;
    this.details = options?.details;
  }
}

export class ValidationError extends AppError {
  readonly status = 400;
  readonly code = "VALIDATION_ERROR" as const;
  constructor(message = "Datos no válidos", options?: { details?: unknown; cause?: unknown }) {
    super(message, options);
  }

  /**
   * Crea un ValidationError a partir de issues de Zod. `details` se envía al
   * cliente, así que solo se copian `path`, `code` y `message`: nunca `input`
   * (en Zod 4 solo existe con `reportInput: true`) ni otros campos con valores
   * enviados por el usuario.
   */
  static fromZod(
    issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; code: string; message: string }>,
    message?: string,
  ): ValidationError {
    const details = issues.map((i) => ({
      path: i.path.map((p) => (typeof p === "symbol" ? String(p) : p)),
      code: i.code,
      message: i.message,
    }));
    return new ValidationError(message, { details });
  }
}
export class UnauthenticatedError extends AppError {
  readonly status = 401;
  readonly code = "UNAUTHENTICATED" as const;
  constructor(message = "Necesitas iniciar sesión") {
    super(message);
  }
}
export class ForbiddenError extends AppError {
  readonly status = 403;
  readonly code = "FORBIDDEN" as const;
  constructor(message = "No tienes permiso para esta acción") {
    super(message);
  }
}
/** También se usa para recursos de otro Space (D-020/D-022): no revelar que existen. */
export class NotFoundError extends AppError {
  readonly status = 404;
  readonly code = "NOT_FOUND" as const;
  constructor(message = "No encontrado") {
    super(message);
  }
}
export class ConflictError extends AppError {
  readonly status = 409;
  readonly code = "CONFLICT" as const;
  constructor(message = "Conflicto con el estado actual", options?: { details?: unknown }) {
    super(message, options);
  }
}
export class RateLimitError extends AppError {
  readonly status = 429;
  readonly code = "RATE_LIMITED" as const;
  constructor(
    public readonly retryAfterSeconds?: number,
    message = "Demasiados intentos. Prueba más tarde",
  ) {
    super(message);
  }
}

const INTERNAL_MESSAGE = "Error interno del servidor";

/** D-029: el 23001 de Postgres (Restrict) se explica sin volcar el error de la base. */
export const RESTRICT_CONFLICT_MESSAGE =
  "No se puede borrar porque otros datos dependen de este registro. Transfiere la propiedad o elimínalos antes.";

/**
 * `23001` (`restrict_violation`). Prisma 6 no lo convierte en P2003.
 * `$executeRaw` lo envuelve como P2010 con `meta.code === "23001"`.
 * `user.delete()` lo deja en el mensaje como `code: "23001"`.
 * Un P2010 con otro SQLSTATE, o un texto que solo menciona el número, sigue siendo 500.
 */
export function isRestrictViolation(err: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = err;
  for (
    let depth = 0;
    depth < 5 && current && typeof current === "object" && !seen.has(current);
    depth++
  ) {
    seen.add(current);
    const verdict = restrictVerdict(current);
    if (verdict !== null) return verdict;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** `true`/`false` si este nivel decide; `null` si no dice nada y hay que mirar `cause`. */
function restrictVerdict(value: object): boolean | null {
  const rec = value as { code?: unknown; message?: unknown; meta?: unknown };
  const metaCode =
    rec.meta && typeof rec.meta === "object" ? (rec.meta as { code?: unknown }).code : undefined;
  if (metaCode === "23001") return true;
  // Otro SQLSTATE explícito (p. ej. P2010 + 23505) no se convierte, aunque el texto cite 23001.
  if (typeof metaCode === "string") return false;
  if (rec.code === "23001") return true;
  if (typeof rec.message === "string" && /code:\s*"23001"/.test(rec.message)) return true;
  return null;
}

/**
 * Convierte cualquier error en {status, body} seguro para el cliente.
 * Los errores desconocidos nunca exponen mensaje, stack ni causa.
 * No hay ruta HTTP de baja (propuesta D-035). Esto solo traduce el 23001
 * cuando alguna ruta lo deje salir.
 */
export function toHttpError(err: unknown): {
  status: number;
  body: ErrorBody;
  headers?: Record<string, string>;
} {
  if (isRestrictViolation(err)) {
    return {
      status: 409,
      body: { error: { code: "CONFLICT", message: RESTRICT_CONFLICT_MESSAGE } },
    };
  }
  if (err instanceof AppError) {
    const body: ErrorBody = { error: { code: err.code, message: err.message } };
    if (err.details !== undefined) body.error.details = err.details;
    const headers =
      err instanceof RateLimitError && err.retryAfterSeconds !== undefined
        ? { "Retry-After": String(err.retryAfterSeconds) }
        : undefined;
    return { status: err.status, body, headers };
  }
  return { status: 500, body: { error: { code: "INTERNAL_ERROR", message: INTERNAL_MESSAGE } } };
}

export class PayloadTooLargeError extends AppError {
  readonly status = 413;
  readonly code = "PAYLOAD_TOO_LARGE" as const;
  constructor(message = "El cuerpo de la petición es demasiado grande") {
    super(message);
  }
}

/** El Content-Type de una mutación JSON no es `application/json`. No repite el valor recibido. */
export class UnsupportedMediaTypeError extends AppError {
  readonly status = 415;
  readonly code = "UNSUPPORTED_MEDIA_TYPE" as const;
  constructor(message = "Esta operación solo acepta JSON") {
    super(message);
  }
}

/**
 * El cuerpo de la petición no llegó entero a tiempo (OBS-1): `Content-Length` mayor que
 * lo enviado, cliente lento o socket abierto sin datos. No incluye tiempos ni detalles internos.
 */
export class RequestTimeoutError extends AppError {
  readonly status = 408;
  readonly code = "REQUEST_TIMEOUT" as const;
  constructor(message = "El cuerpo de la petición no llegó a tiempo") {
    super(message);
  }
}
