import { NextResponse } from "next/server";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { assertApiMutation } from "@/server/http/same-origin";
import { writeAppearanceCookies } from "@/server/preferences/appearance-cookies";
import { loadPreferences, updatePreferences } from "@/server/preferences/preferences";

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

/** GET /api/v1/preferences — preferencias de la cuenta de la sesión. */
export async function GET(req: Request): Promise<NextResponse> {
  try {
    const userId = await sessionUserId(req);
    return seal(NextResponse.json({ preferences: await loadPreferences(prisma, { userId }) }));
  } catch (err) {
    return fail(err, "preferences.read.failed");
  }
}

/**
 * PATCH /api/v1/preferences — solo los campos enviados. 400 si algo no es válido,
 * 409 si `maxDesktops` queda por debajo de los escritorios existentes (DSK-3).
 * El usuario sale de la sesión; un `userId` en el cuerpo es una clave no permitida (400).
 */
export async function PATCH(req: Request): Promise<NextResponse> {
  try {
    assertApiMutation(req.headers, getEnv().APP_URL);
    const userId = await sessionUserId(req);
    const body = await readJsonBody(req);
    const preferences = await updatePreferences(prisma, { userId }, body);
    const res = NextResponse.json({ preferences });
    writeAppearanceCookies(res.cookies, preferences, getEnv().APP_URL);
    return seal(res);
  } catch (err) {
    return fail(err, "preferences.update.failed");
  }
}
