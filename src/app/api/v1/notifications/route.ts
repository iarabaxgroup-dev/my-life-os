import { NextResponse } from "next/server";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { listNotifications, parseListNotificationsQuery } from "@/modules/notifications";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";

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

/** GET /api/v1/notifications?unread=&limit= — bandeja del usuario en sus espacios activos. */
export async function GET(req: Request): Promise<NextResponse> {
  try {
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const url = new URL(req.url);
    const query = parseListNotificationsQuery(url.searchParams);
    const inbox = await listNotifications(prisma, session.userId, query);
    return seal(NextResponse.json(inbox));
  } catch (err) {
    return fail(err, "notifications.list.failed");
  }
}
