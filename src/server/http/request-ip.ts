import { resolveClientIp } from "./client-ip";
import { verifiedSocketIp } from "./socket-stamp";

/** IP de la petición según D-023: socket sellado y, solo entonces, el proxy de confianza. */
export function clientIpFrom(headers: Headers, trustedProxy: string | undefined): string {
  return resolveClientIp({
    socketIp: verifiedSocketIp(headers),
    forwardedFor: headers.get("x-forwarded-for"),
    trustedProxy,
  });
}
