// D-023. La IP de rate limit y auditoría no sale de una cabecera que el cliente pueda inventar.
import { z } from "zod";

const ipv4 = z.ipv4();
const ipv6 = z.ipv6();

/**
 * Normaliza una IP de socket o de cabecera.
 * `::ffff:127.0.0.1` cuenta como `127.0.0.1` para poder comparar con `TRUSTED_PROXY`.
 * Devuelve null si el texto no es una IP.
 */
export function normalizeIp(raw: string): string | null {
  let value = raw.trim();
  if (value.startsWith("[") && value.endsWith("]")) value = value.slice(1, -1);
  const zone = value.indexOf("%");
  if (zone !== -1) value = value.slice(0, zone);
  if (value.toLowerCase().startsWith("::ffff:")) {
    const mapped = value.slice("::ffff:".length);
    if (ipv4.safeParse(mapped).success) value = mapped;
  }
  if (ipv4.safeParse(value).success) return value;
  if (ipv6.safeParse(value).success) return value.toLowerCase();
  return null;
}

/** La IP de más a la derecha que sea válida. Caddy añade al final la que él ve. */
export function rightmostForwardedIp(header: string | null): string | null {
  if (!header) return null;
  const parts = header.split(",");
  for (const part of parts.reverse()) {
    const ip = normalizeIp(part);
    if (ip) return ip;
  }
  return null;
}

/**
 * D-023: `X-Forwarded-For` solo si el peer TCP es exactamente `TRUSTED_PROXY`.
 * Si no hay IP de socket verificada, no se fía de la cabecera y devuelve `unverified`
 * (un solo cubo de rate limit; no abre un cubo por cada valor inventado).
 */
export function resolveClientIp(input: {
  socketIp: string | null;
  forwardedFor: string | null;
  trustedProxy: string | undefined;
}): string {
  const socket = input.socketIp ? normalizeIp(input.socketIp) : null;
  const trusted = input.trustedProxy ? normalizeIp(input.trustedProxy) : null;
  if (socket && trusted && socket === trusted) {
    return rightmostForwardedIp(input.forwardedFor) ?? socket;
  }
  return socket ?? "unverified";
}
