import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { duplicateDesktop } from "@/modules/desktops";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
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

type RouteCtx = { params: Promise<{ id: string }> };

/** POST /api/v1/desktops/:id/duplicate — duplica un escritorio respetando el límite (409). */
export async function POST(req: Request, context: RouteCtx): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertApiMutation(req.headers, env.APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const { id } = await context.params;
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const desktop = await duplicateDesktop(prisma, { userId: session.userId }, id, { ip });
    return seal(NextResponse.json({ desktop }, { status: 201 }));
  } catch (err) {
    return fail(err, "desktops.duplicate.failed");
  }
}
