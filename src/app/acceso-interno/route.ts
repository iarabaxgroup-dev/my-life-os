import { denyUnauthenticated, privateNotFound } from "@/server/auth/route-guard";
import { pathSurface } from "@/server/auth/route-policy";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Puerta Node de F1-05. El middleware Edge reescribe aquí las rutas privadas
 * cuando la cookie tiene forma de token. No es un módulo de producto: no lee
 * un spaceId del cliente y no devuelve datos de la cuenta. Una sesión válida
 * sobre una URL que no existe responde 404, el mismo cuerpo que un recurso ajeno.
 */
async function handle(req: Request): Promise<Response> {
  const raw = req.headers.get("x-mylifeos-path") ?? "";
  const path = raw.startsWith("/") && raw.length <= 512 && !/[\r\n]/.test(raw) ? raw : "/";
  const surface = pathSurface(path);
  const session = await readSession(prisma, sessionTokenFromRequest(req));
  if (!session) return denyUnauthenticated(req, surface);
  return privateNotFound(surface);
}

export function GET(req: Request): Promise<Response> {
  return handle(req);
}
export function POST(req: Request): Promise<Response> {
  return handle(req);
}
export function PUT(req: Request): Promise<Response> {
  return handle(req);
}
export function PATCH(req: Request): Promise<Response> {
  return handle(req);
}
export function DELETE(req: Request): Promise<Response> {
  return handle(req);
}
export function HEAD(req: Request): Promise<Response> {
  return handle(req);
}
