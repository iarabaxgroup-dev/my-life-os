import { NextResponse } from "next/server";
import { toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import {
  deleteSessionByToken,
  readCookie,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/server/auth/session";
import { prisma } from "@/server/db";
import { assertSameOrigin } from "@/server/http/same-origin";

export const runtime = "nodejs";

/** POST /api/v1/auth/logout — borra la sesión actual y la cookie. Siempre 204. */
export async function POST(req: Request): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertSameOrigin(req.headers, env.APP_URL);
    const token = readCookie(req.headers.get("cookie"), SESSION_COOKIE);
    if (token) {
      const removed = await deleteSessionByToken(prisma, token);
      if (removed) logger.info("auth.logout", {});
    }
    const res = new NextResponse(null, { status: 204 });
    res.cookies.set(SESSION_COOKIE, "", sessionCookieOptions(env.APP_URL, 0));
    return res;
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.logout.failed", { error: (err as Error)?.name });
    return NextResponse.json(body, { status, headers });
  }
}
