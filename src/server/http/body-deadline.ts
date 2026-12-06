// OBS-1: Next espera a que llegue TODO el cuerpo antes de llamar al route handler (el middleware
// clona el stream y el router hace `await clonableBody.finalize()`). Con `Content-Length` mayor
// que lo enviado y el socket abierto, el handler nunca arranca y `readJsonBody` no llega a
// ejecutarse: ni su tope de bytes ni su plazo sirven. Hay que cortar en la capa HTTP de Node,
// antes de Next, igual que el sello de socket (D-023).
//
//  - Plazo total para recibir el cuerpo de cualquier petición que lo lleve → 408.
//  - Mutación JSON de la API que ya pasa el criterio Origin/Host/X-Requested-With/Content-Type
//    y declara un `Content-Length` por encima del tope → 413 sin esperar el cuerpo. Si el criterio
//    D-036 falla, no se decide nada aquí: manda el 403/415 del middleware y, si el cuerpo no llega,
//    el 408.
// Nunca se envían tiempos, rutas ni errores internos.
import {
  Server,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { PayloadTooLargeError, RequestTimeoutError, toHttpError } from "@/core/errors";
import { baseSecurityHeaders } from "@/core/security-headers";
import { evaluateApiMutation, isGuardedApiMutation } from "./mutation-guard";
import { BODY_READ_TIMEOUT_MS, DEFAULT_JSON_LIMIT } from "./read-json";

const MARK = Symbol.for("myos.body-deadline");

export interface BodyDeadlineOptions {
  timeoutMs?: number;
  jsonLimit?: number;
  /** `APP_URL`. Sin él (o inválido) no se rechaza por tamaño por adelantado. */
  appUrl?: string;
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

/**
 * Aplica la política a una petición. Devuelve `true` si ya la respondió (y Next no debe verla).
 * En el resto de casos arma el plazo y devuelve `false`.
 */
export function enforceBodyDeadline(
  req: IncomingMessage,
  res: ServerResponse,
  options: BodyDeadlineOptions = {},
): boolean {
  if (!requestHasBody(req.headers)) return false;
  const limit = options.jsonLimit ?? DEFAULT_JSON_LIMIT;
  const appUrl = options.appUrl ?? process.env.APP_URL;
  const pathname = pathnameOf(req.url);
  if (
    appUrl &&
    pathname !== null &&
    isGuardedApiMutation(pathname, req.method ?? "GET") &&
    declaredLengthRejected(req.headers, limit) &&
    evaluateApiMutation(headerSource(req.headers), appUrl).ok
  ) {
    reject(req, res, new PayloadTooLargeError());
    return true;
  }
  if (req.complete) return false;
  const timer = setTimeout(() => {
    // Con el cuerpo ya entero no hay nada que cortar (lo que tarde el handler es otra cosa).
    if (!req.complete) reject(req, res, new RequestTimeoutError());
  }, options.timeoutMs ?? BODY_READ_TIMEOUT_MS);
  timer.unref();
  const stop = () => clearTimeout(timer);
  req.once("end", stop);
  req.once("close", stop);
  res.once("close", stop);
  return false;
}

/** Hay que llamarlo al arrancar el servidor Node (junto a `installSocketStamp`). */
export function installBodyDeadline(): void {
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
      if (req?.headers && res && enforceBodyDeadline(req, res)) return true;
    }
    return orig.call(this, event, ...args);
  } as typeof proto.emit;
  /* eslint-enable security/detect-object-injection */
}
