// OBS-1: Next espera a que llegue TODO el cuerpo antes de llamar al route handler (el middleware
// clona el stream y el router hace `await clonableBody.finalize()`). Con `Content-Length` mayor
// que lo enviado y el socket abierto, el handler nunca arranca y `readJsonBody` no llega a
// ejecutarse: ni su tope de bytes ni su plazo sirven. Hay que cortar en la capa HTTP de Node,
// antes de Next, igual que el sello de socket (D-023).
//
//  - Plazo total para recibir el cuerpo de cualquier petición que lo lleve → 408.
//  - Tope de bytes por petición (CR63-1): 16 KB en las mutaciones JSON de la API, 1 MB en el resto,
//    sobrescribible por ruta en `ROUTE_BODY_POLICIES` (F1-13). Se cuenta lo que entra por el socket,
//    sin consumir el stream de la petición (Next lo lee después). Por encima del tope → 413 y se
//    cierra la conexión; así ni `chunked` ni un `Content-Length` que miente retienen memoria.
//  - Un `Content-Length` por encima del tope se rechaza (413) sin esperar el cuerpo. En una mutación
//    JSON de la API solo si ya pasa Origin/Host/X-Requested-With/Content-Type (D-036): si el criterio
//    falla, el exceso de bytes se corta con el 403/415 que daría el middleware, y si el cuerpo no
//    llega, con el 408.
// Nunca se envían tiempos, rutas ni errores internos.
import {
  Server,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import {
  ForbiddenError,
  PayloadTooLargeError,
  RequestTimeoutError,
  toHttpError,
  UnsupportedMediaTypeError,
} from "@/core/errors";
import { baseSecurityHeaders } from "@/core/security-headers";
import { normalizePath } from "@/server/auth/route-policy";
import { evaluateApiMutation, isGuardedApiMutation } from "./mutation-guard";
import {
  BODY_FRAMING_SLACK,
  BODY_READ_TIMEOUT_MS,
  DEFAULT_BODY_LIMIT,
  DEFAULT_JSON_LIMIT,
  FILE_UPLOAD_BODY_LIMIT,
  FILE_UPLOAD_TIMEOUT_MS,
} from "./body-limits";

const MARK = Symbol.for("myos.body-deadline");

export interface BodyPolicy {
  /** Máximo de bytes del cuerpo. */
  maxBytes: number;
  /** Plazo total para recibirlo. */
  timeoutMs: number;
}

export interface RouteBodyPolicy {
  match: (pathname: string, method: string) => boolean;
  policy: Partial<BodyPolicy>;
}

/**
 * Política por ruta. Vacía hoy. F1-13 (subida de archivos) añadirá aquí su ruta con su propio
 * tope y plazo; sin esa entrada, una subida grande o lenta recibiría 413 o 408.
 * Tiene prioridad sobre el tope JSON y sobre el global.
 */
export const ROUTE_BODY_POLICIES: readonly RouteBodyPolicy[] = [
  {
    match: (pathname, method) =>
      method.toUpperCase() === "POST" && normalizePath(pathname) === "/api/v1/files",
    policy: {
      maxBytes: FILE_UPLOAD_BODY_LIMIT,
      timeoutMs: FILE_UPLOAD_TIMEOUT_MS,
    },
  },
];

export interface BodyDeadlineOptions {
  timeoutMs?: number;
  jsonLimit?: number;
  /** Tope de las peticiones que no son mutaciones JSON ni tienen política propia. */
  defaultLimit?: number;
  routePolicies?: readonly RouteBodyPolicy[];
  /** `APP_URL`. Sin él (o inválido) no se aplica el criterio D-036 a las mutaciones JSON. */
  appUrl?: string;
}

interface ResolvedPolicy extends BodyPolicy {
  /** Mutación JSON de la API: D-036 decide qué error corresponde al exceso. */
  guardedJson: boolean;
}

function resolvePolicy(
  pathname: string | null,
  method: string,
  options: BodyDeadlineOptions,
): ResolvedPolicy {
  const timeoutMs = options.timeoutMs ?? BODY_READ_TIMEOUT_MS;
  if (pathname !== null) {
    for (const route of options.routePolicies ?? ROUTE_BODY_POLICIES) {
      if (route.match(pathname, method)) {
        return {
          maxBytes: route.policy.maxBytes ?? options.defaultLimit ?? DEFAULT_BODY_LIMIT,
          timeoutMs: route.policy.timeoutMs ?? timeoutMs,
          guardedJson: false,
        };
      }
    }
    if (isGuardedApiMutation(pathname, method)) {
      return { maxBytes: options.jsonLimit ?? DEFAULT_JSON_LIMIT, timeoutMs, guardedJson: true };
    }
  }
  return { maxBytes: options.defaultLimit ?? DEFAULT_BODY_LIMIT, timeoutMs, guardedJson: false };
}

function headerSource(headers: IncomingHttpHeaders) {
  return {
    get(name: string): string | null {
      // `name` es siempre un literal de este módulo o del guardia, en minúsculas.
      // eslint-disable-next-line security/detect-object-injection
      const value = headers[name];
      if (Array.isArray(value)) return value.join(", ");
      return value ?? null;
    },
  };
}

/** ¿La petición anuncia cuerpo? (`Content-Length` distinto de 0 o `Transfer-Encoding`.) */
export function requestHasBody(headers: IncomingHttpHeaders): boolean {
  if (headers["transfer-encoding"] !== undefined) return true;
  const length = headers["content-length"];
  return typeof length === "string" && length.trim() !== "" && !/^0+$/.test(length.trim());
}

/** `true` si el `Content-Length` no es numérico o supera `limit`. */
export function declaredLengthRejected(headers: IncomingHttpHeaders, limit: number): boolean {
  const length = headers["content-length"];
  if (length === undefined) return false;
  return typeof length !== "string" || !/^\d+$/.test(length) || Number(length) > limit;
}

function pathnameOf(url: string | undefined): string | null {
  try {
    return new URL(url ?? "/", "http://localhost").pathname;
  } catch {
    return null;
  }
}

function reject(req: IncomingMessage, res: ServerResponse, error: Error): void {
  if (res.headersSent || res.writableEnded) return;
  const { status, body } = toHttpError(error);
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Length", Buffer.byteLength(payload));
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Connection", "close");
  for (const header of baseSecurityHeaders()) res.setHeader(header.key, header.value);
  res.end(payload, () => req.socket.destroySoon());
}

/** Error del exceso de bytes: en una mutación JSON, antes lo que diría el guardia D-036. */
function overflowError(
  req: IncomingMessage,
  policy: ResolvedPolicy,
  appUrl: string | undefined,
): Error {
  if (policy.guardedJson && appUrl) {
    const verdict = evaluateApiMutation(headerSource(req.headers), appUrl);
    if (!verdict.ok) {
      return verdict.status === 415 ? new UnsupportedMediaTypeError() : new ForbiddenError();
    }
  }
  return new PayloadTooLargeError();
}

/**
 * Aplica la política a una petición. Devuelve `true` si ya la respondió (y Next no debe verla).
 * En el resto de casos arma el plazo y el contador de bytes y devuelve `false`.
 */
export function enforceBodyDeadline(
  req: IncomingMessage,
  res: ServerResponse,
  options: BodyDeadlineOptions = {},
): boolean {
  if (!requestHasBody(req.headers)) return false;
  const appUrl = options.appUrl ?? process.env.APP_URL;
  const pathname = pathnameOf(req.url);
  const policy = resolvePolicy(pathname, req.method ?? "GET", options);
  if (declaredLengthRejected(req.headers, policy.maxBytes)) {
    const error = overflowError(req, policy, appUrl);
    // En una mutación JSON con D-036 fallido no se decide por adelantado (manda el 403/415 del
    // middleware o el 408); el exceso real de bytes lo corta el contador de abajo.
    if (error instanceof PayloadTooLargeError) {
      reject(req, res, error);
      return true;
    }
  }
  if (req.complete) return false;

  const timer = setTimeout(() => {
    // Con el cuerpo ya entero no hay nada que cortar (lo que tarde el handler es otra cosa).
    if (!req.complete) reject(req, res, new RequestTimeoutError());
  }, policy.timeoutMs);
  timer.unref();

  // CR63-1: cuenta los bytes que entran por el socket desde ahora. Un listener propio de `data`
  // en el socket no consume nada (el parser HTTP ya lo lee) y no toca el stream de la petición.
  // Los bytes que llegaron junto a las cabeceras quedan en la línea base (como mucho, una lectura).
  const socket = req.socket;
  const baseline = socket.bytesRead;
  const cap = policy.maxBytes + BODY_FRAMING_SLACK;
  const onData = () => {
    if (req.complete) return stop(); // lo que llegue después es de otra petición (pipelining)
    if (socket.bytesRead - baseline > cap) {
      stop();
      reject(req, res, overflowError(req, policy, appUrl));
    }
  };
  socket.on("data", onData);

  function stop() {
    clearTimeout(timer);
    socket.off("data", onData);
  }
  req.once("end", stop);
  req.once("close", stop);
  res.once("close", stop);
  return false;
}

/**
 * Hay que llamarlo al arrancar el servidor Node (junto a `installSocketStamp`).
 * Idempotente: las opciones solo cuentan en la primera llamada (los tests inyectan plazos cortos).
 */
export function installBodyDeadline(options: BodyDeadlineOptions = {}): void {
  // Claves fijas (símbolo interno), no datos del cliente.
  /* eslint-disable security/detect-object-injection */
  const proto = Server.prototype as typeof Server.prototype & { [MARK]?: true };
  if (proto[MARK]) return;
  proto[MARK] = true;
  const orig = proto.emit as (this: Server, event: string | symbol, ...args: unknown[]) => boolean;
  proto.emit = function (this: Server, event: string | symbol, ...args: unknown[]): boolean {
    if (event === "request") {
      const req = args[0] as IncomingMessage | undefined;
      const res = args[1] as ServerResponse | undefined;
      if (req?.headers && res && enforceBodyDeadline(req, res, options)) return true;
    }
    return orig.call(this, event, ...args);
  } as typeof proto.emit;
  /* eslint-enable security/detect-object-injection */
}
