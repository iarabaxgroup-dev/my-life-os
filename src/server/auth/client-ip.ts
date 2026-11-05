// Solo servidor. IP del cliente para rate limit y AuditLog (D-023).
import { z } from "zod";

function isDigits(value: string, max: number): boolean {
  if (value.length === 0 || value.length > max) return false;
  for (const ch of value) {
    if (ch < "0" || ch > "9") return false;
  }
  return true;
}

/** Devuelve una IP canónica o null si el texto no es una IP. */
export function normalizeIp(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  let value = raw.trim();
  if (value.length === 0 || value.length > 128) return null;
  if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
  if (value.startsWith("[") && value.includes("]")) value = value.slice(1, value.indexOf("]"));
  const zone = value.indexOf("%");
  if (zone !== -1) value = value.slice(0, zone);
  const colon = value.lastIndexOf(":");
  if (colon > 0 && value.indexOf(":") === colon && isDigits(value.slice(colon + 1), 5)) {
    value = value.slice(0, colon);
  }
  if (value.toLowerCase().startsWith("::ffff:")) {
    const mapped = value.slice("::ffff:".length);
    if (z.ipv4().safeParse(mapped).success) value = mapped;
  }
  if (z.ipv4().safeParse(value).success) return value;
  if (z.ipv6().safeParse(value).success) return value.toLowerCase();
  return null;
}

export interface ClientIpInput {
  /** Cabecera `X-Forwarded-For` tal cual llega. No se usa si el peer no es el proxy. */
  forwardedFor: string | null;
  /** IP del socket TCP. Si el runtime no la expone, null: no se fía de cabeceras. */
  socketIp: string | null;
  /** `TRUSTED_PROXY`. Solo entonces se lee `X-Forwarded-For`. */
  trustedProxy: string | undefined;
}

/**
 * D-023: `X-Forwarded-For` solo si el peer es el proxy de confianza.
 * Se usa la entrada de la derecha que no sea el propio proxy (la que añade Caddy):
 * un cliente puede prefijar IP falsas, no puede cambiar la última que escribe el proxy.
 * Sin IP de socket no hay forma de saber quién es el peer, así que la cabecera se ignora.
 */
export function resolveClientIp(input: ClientIpInput): string | null {
  const socket = normalizeIp(input.socketIp);
  const proxy = normalizeIp(input.trustedProxy ?? null);
  if (socket !== null && proxy !== null && socket === proxy) {
    const hops = (input.forwardedFor ?? "").split(",").reverse();
    for (const raw of hops) {
      const hop = normalizeIp(raw);
      if (hop !== null && hop !== proxy) return hop;
    }
    return null;
  }
  return socket;
}

/** Next.js a veces deja la IP del peer en `request.ip`. Si no está, null. */
export function socketIpFromRequest(req: Request): string | null {
  const candidate = (req as Request & { ip?: unknown }).ip;
  return typeof candidate === "string" ? candidate : null;
}

export function clientContext(
  req: Request,
  trustedProxy: string | undefined,
): { ip: string | null; userAgent: string | null } {
  return {
    ip: resolveClientIp({
      forwardedFor: req.headers.get("x-forwarded-for"),
      socketIp: socketIpFromRequest(req),
      trustedProxy,
    }),
    userAgent: req.headers.get("user-agent"),
  };
}
