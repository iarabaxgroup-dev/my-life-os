import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { deleteDesktop, getDesktop, updateDesktop } from "@/modules/desktops";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function seal<T extends NextResponse>(res: T): T {
  res.headers.set("Cache-Control", "no-store");
  return res;
}

function fail(err: unknown, event: string): NextResponse {
  const { status, body, headers } = toHttpError(err);
  if (status >= 500) logger.error(event, { error: (err as Error)?.name });
  return seal(NextResponse.json(body, { status, headers }));
}

async function sessionUserId(req: Request): Promise<string> {
  const session = await readSession(prisma, sessionTokenFromRequest(req));
  if (!session) throw new UnauthenticatedError();
  return session.userId;
}

type RouteCtx = { params: Promise<{ id: string }> };

/** GET /api/v1/desktops/:id — detalle de un escritorio del usuario (ajeno/inexistente → 404). */
export async function GET(req: Request, context: RouteCtx): Promise<NextResponse> {
  try {
    const userId = await sessionUserId(req);
    const { id } = await context.params;
    const desktop = await getDesktop(prisma, { userId }, id);
    return seal(NextResponse.json({ desktop }));
  } catch (err) {
    return fail(err, "desktops.read.failed");
  }
}

/** PATCH /api/v1/desktops/:id — renombra, cambia icono o marca como inicio (`isDefault`). */
export async function PATCH(req: Request, context: RouteCtx): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertApiMutation(req.headers, env.APP_URL);
    const userId = await sessionUserId(req);
    const { id } = await context.params;
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const desktop = await updateDesktop(prisma, { userId }, id, body, { ip });
    return seal(NextResponse.json({ desktop }));
  } catch (err) {
    return fail(err, "desktops.update.failed");
  }
}

/** DELETE /api/v1/desktops/:id — borrado lógico (D-013); impide borrar el último (409). */
export async function DELETE(req: Request, context: RouteCtx): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertApiMutation(req.headers, env.APP_URL);
    const userId = await sessionUserId(req);
    const { id } = await context.params;
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const result = await deleteDesktop(prisma, { userId }, id, { ip });
    return seal(NextResponse.json(result));
  } catch (err) {
    return fail(err, "desktops.delete.failed");
  }
}
