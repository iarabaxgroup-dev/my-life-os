// Sello de la IP del socket. Next entrega al route handler un Request web sin `socket`
// y, si el cliente ya mandó `X-Forwarded-For`, no guarda la IP del peer (base-server).
// Este sello se calcula con un secreto de proceso: el cliente no puede fabricarlo.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Server, type IncomingMessage } from "node:http";
import { normalizeIp } from "./client-ip";

const SOCKET_IP_HEADER = "x-myos-socket-ip";
const SOCKET_MAC_HEADER = "x-myos-socket-mac";
const MARK = Symbol.for("myos.socket-stamp");

const globalSecret = globalThis as typeof globalThis & { __myosSocketSecret?: Buffer };
globalSecret.__myosSocketSecret ??= randomBytes(32);

function macFor(ip: string): string {
  return createHmac("sha256", globalSecret.__myosSocketSecret ?? randomBytes(32))
    .update(ip)
    .digest("base64url");
}

function macMatches(ip: string, given: string): boolean {
  const expected = Buffer.from(macFor(ip));
  const got = Buffer.from(given);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

/** Pone en unas cabeceras el sello de `socketIp`. Lo usa el parche HTTP y los tests. */
export function stampSocketHeaders(headers: Headers, socketIp: string): void {
  const ip = normalizeIp(socketIp);
  headers.delete(SOCKET_IP_HEADER);
  headers.delete(SOCKET_MAC_HEADER);
  if (!ip) return;
  headers.set(SOCKET_IP_HEADER, ip);
  headers.set(SOCKET_MAC_HEADER, macFor(ip));
}

/**
 * IP del peer solo si el sello coincide. Una cabecera puesta por el cliente, sin sello
 * válido, se ignora (devuelve null y D-023 no leerá `X-Forwarded-For`).
 */
export function verifiedSocketIp(headers: Headers): string | null {
  const raw = headers.get(SOCKET_IP_HEADER);
  const mac = headers.get(SOCKET_MAC_HEADER);
  if (!raw || !mac) return null;
  const ip = normalizeIp(raw);
  if (!ip || !macMatches(ip, mac)) return null;
  return ip;
}

/**
 * En cada petición HTTP del proceso, borra cualquier sello que viniera del cliente y
 * escribe el de `socket.remoteAddress`. Hay que llamarlo al arrancar el servidor Node.
 */
export function installSocketStamp(): void {
  // Claves fijas (símbolo interno y nombres de cabecera constantes), no datos del cliente.
  /* eslint-disable security/detect-object-injection */
  const proto = Server.prototype as typeof Server.prototype & { [MARK]?: true };
  if (proto[MARK]) return;
  proto[MARK] = true;
  const orig = proto.emit as (this: Server, event: string | symbol, ...args: unknown[]) => boolean;
  proto.emit = function (this: Server, event: string | symbol, ...args: unknown[]): boolean {
    if (event === "request") {
      const req = args[0] as IncomingMessage | undefined;
      if (req?.headers && req.socket) {
        delete req.headers[SOCKET_IP_HEADER];
        delete req.headers[SOCKET_MAC_HEADER];
        const ip = req.socket.remoteAddress ? normalizeIp(req.socket.remoteAddress) : null;
        if (ip) {
          req.headers[SOCKET_IP_HEADER] = ip;
          req.headers[SOCKET_MAC_HEADER] = macFor(ip);
        }
      }
    }
    return orig.call(this, event, ...args);
  } as typeof proto.emit;
  /* eslint-enable security/detect-object-injection */
}
