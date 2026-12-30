import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { markNotificationRead } from "@/modules/notifications";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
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

/** POST /api/v1/notifications/:id/read — marca una notificación propia como leída (404 si ajena). */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    assertApiMutation(req.headers, getEnv().APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    await readJsonBody(req);
    const { id } = await context.params;
    const notification = await markNotificationRead(prisma, session.userId, id);
    return seal(NextResponse.json({ notification }));
  } catch (err) {
    return fail(err, "notifications.read.failed");
  }
}
