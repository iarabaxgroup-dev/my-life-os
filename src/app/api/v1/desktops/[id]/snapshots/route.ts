import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { createDesktopSnapshot, listDesktopSnapshots } from "@/modules/desktops";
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

/** GET /api/v1/desktops/:id/snapshots — lista hasta 20 instantáneas del escritorio (D-022). */
export async function GET(req: Request, context: RouteCtx): Promise<NextResponse> {
  try {
    const userId = await sessionUserId(req);
    const { id } = await context.params;
    const result = await listDesktopSnapshots(prisma, { userId }, id);
    return seal(NextResponse.json(result));
  } catch (err) {
    return fail(err, "desktops.snapshots.list.failed");
  }
}

/** POST /api/v1/desktops/:id/snapshots — crea una instantánea del escritorio (D-022, D-036). */
export async function POST(req: Request, context: RouteCtx): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertApiMutation(req.headers, env.APP_URL);
    const userId = await sessionUserId(req);
    const { id } = await context.params;
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const result = await createDesktopSnapshot(prisma, { userId }, id, body, { ip });
    return seal(NextResponse.json(result, { status: 201 }));
  } catch (err) {
    return fail(err, "desktops.snapshots.create.failed");
  }
}
