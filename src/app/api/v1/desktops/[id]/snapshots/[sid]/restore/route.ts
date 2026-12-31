import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { restoreDesktopSnapshot } from "@/modules/desktops";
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

async function sessionUserId(req: Request): Promise<string> {
  const session = await readSession(prisma, sessionTokenFromRequest(req));
  if (!session) throw new UnauthenticatedError();
  return session.userId;
}

type RouteCtx = { params: Promise<{ id: string; sid: string }> };

/** POST /api/v1/desktops/:id/snapshots/:sid/restore — restaura exactamente una instantánea (D-022, D-036). */
export async function POST(req: Request, context: RouteCtx): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertApiMutation(req.headers, env.APP_URL);
    const userId = await sessionUserId(req);
    const { id, sid } = await context.params;
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const result = await restoreDesktopSnapshot(prisma, { userId }, id, sid, { ip });
    return seal(NextResponse.json(result));
  } catch (err) {
    return fail(err, "desktops.snapshots.restore.failed");
  }
}
