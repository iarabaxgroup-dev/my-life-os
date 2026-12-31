import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { deleteCalendarEvent, getCalendarEventById, updateCalendarEvent } from "@/modules/calendar";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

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

export async function GET(req: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const userId = await sessionUserId(req);
    const { id } = await context.params;
    const result = await getCalendarEventById(prisma, { userId }, id);
    return seal(NextResponse.json(result));
  } catch (err) {
    return fail(err, "calendar.events.get.failed");
  }
}

export async function PATCH(req: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertApiMutation(req.headers, env.APP_URL);
    const userId = await sessionUserId(req);
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const { id } = await context.params;
    const result = await updateCalendarEvent(prisma, { userId }, id, body, { ip });
    return seal(NextResponse.json(result));
  } catch (err) {
    return fail(err, "calendar.events.update.failed");
  }
}

export async function DELETE(req: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertApiMutation(req.headers, env.APP_URL);
    const userId = await sessionUserId(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const { id } = await context.params;
    const result = await deleteCalendarEvent(prisma, { userId }, id, { ip });
    return seal(NextResponse.json(result));
  } catch (err) {
    return fail(err, "calendar.events.delete.failed");
  }
}
