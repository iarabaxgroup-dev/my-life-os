// Respuestas de la puerta. No importa Prisma: el middleware Edge también las usa.
import { NotFoundError, UnauthenticatedError, toHttpError } from "@/core/errors";
import { baseSecurityHeaders } from "@/core/security-headers";
import type { RouteSurface } from "./route-policy";

function applyCommon(res: Response): Response {
  // La CSP con nonce la pone el middleware: aquí no hay un nonce fiable
  // (un header del cliente no cuenta) y una CSP distinta se sumaría a la otra.
  for (const header of baseSecurityHeaders()) res.headers.set(header.key, header.value);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

function json(status: number, body: unknown): Response {
  return applyCommon(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json; charset=utf-8" },
    }),
  );
}

/** Sin sesión válida. La página va al login, sin `next`. La API no dice si el recurso existe. */
export function denyUnauthenticated(req: Request, surface: RouteSurface): Response {
  if (surface === "api") {
    return json(401, toHttpError(new UnauthenticatedError()).body);
  }
  const location = new URL("/login", req.url);
  location.search = "";
  location.hash = "";
  return applyCommon(
    new Response(null, { status: 303, headers: { location: location.toString() } }),
  );
}

/** Hay sesión, pero esta URL no es un recurso de la cuenta. No eco del id ni del usuario. */
export function privateNotFound(surface: RouteSurface): Response {
  if (surface === "api") return json(404, toHttpError(new NotFoundError()).body);
  return applyCommon(
    new Response("No encontrado", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    }),
  );
}
