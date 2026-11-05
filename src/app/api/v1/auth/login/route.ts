import { NextResponse } from "next/server";
import { toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { clientContext } from "@/server/auth/client-ip";
import { loginUser } from "@/server/auth/login";
import { SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { assertSameOrigin } from "@/server/http/same-origin";

export const runtime = "nodejs";

/** POST /api/v1/auth/login — cookie de sesión (F1-04). */
export async function POST(req: Request): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertSameOrigin(req.headers, env.APP_URL);
    const body = await readJsonBody(req);
    const ctx = clientContext(req, env.TRUSTED_PROXY);
    const result = await loginUser(prisma, body, ctx);
    const res = NextResponse.json(
      {
        user: {
          id: result.user.id,
          email: result.user.email,
          displayName: result.user.displayName,
        },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
    res.cookies.set(SESSION_COOKIE, result.token, sessionCookieOptions(env.APP_URL));
    return res;
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.login.failed", { error: (err as Error)?.name });
    return NextResponse.json(body, { status, headers });
  }
}
