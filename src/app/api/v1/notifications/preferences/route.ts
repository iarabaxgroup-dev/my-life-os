import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { listNotificationPreferences, updateNotificationPreference } from "@/modules/notifications";
import { clientIpFrom } from "@/server/http/request-ip";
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

/** GET /api/v1/notifications/preferences — preferencias por tipo de la cuenta autenticada. */
export async function GET(req: Request): Promise<NextResponse> {
  try {
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const preferences = await listNotificationPreferences(prisma, session.userId);
    return seal(NextResponse.json({ preferences }));
  } catch (err) {
    return fail(err, "notifications.preferences.read.failed");
  }
}

/** PATCH /api/v1/notifications/preferences — actualiza una preferencia por tipo. */
export async function PATCH(req: Request): Promise<NextResponse> {
  try {
    assertApiMutation(req.headers, getEnv().APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, getEnv().TRUSTED_PROXY);
    const result = await updateNotificationPreference(prisma, session.userId, body, { ip });
    return seal(NextResponse.json(result));
  } catch (err) {
    return fail(err, "notifications.preferences.update.failed");
  }
}
