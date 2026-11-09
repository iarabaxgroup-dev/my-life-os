import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_GATE_PATH, edgeDecision } from "@/server/auth/route-policy";
import { denyUnauthenticated } from "@/server/auth/route-guard";
import { sessionTokenFromRequest } from "@/server/auth/session-cookie";

/**
 * F1-05. Next 15 ejecuta el middleware en Edge, sin Prisma. Aquí solo se mira la
 * forma del token. Si la forma es válida, se reescribe a la puerta Node, que lee
 * la sesión en la base. Las rutas públicas (inicio, login, registro, catálogo y
 * auth) siguen. No se fía de un userId del cliente.
 */
export function middleware(req: NextRequest) {
  const decision = edgeDecision(req.nextUrl.pathname, sessionTokenFromRequest(req));
  if (decision.kind === "next") return NextResponse.next();
  if (decision.kind === "deny") return denyUnauthenticated(req, decision.surface);

  const headers = new Headers(req.headers);
  headers.set("x-mylifeos-path", decision.pathname);
  const url = req.nextUrl.clone();
  url.pathname = ACCESS_GATE_PATH;
  url.search = "";
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
