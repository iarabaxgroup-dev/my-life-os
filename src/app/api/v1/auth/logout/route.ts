import { NextResponse } from "next/server";
import { toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { clearSessionCookie, sealAuthResponse } from "@/server/auth/http-cookie";
import { revokeSessionByToken, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";

/**
 * POST /api/v1/auth/logout — borra la sesión de esta cookie y la caduca.
 * Sin cookie, o con una ya revocada, responde igual (204): no dice si existía.
 */
export async function POST(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    await revokeSessionByToken(prisma, sessionTokenFromRequest(req), { ip });
    const res = new NextResponse(null, { status: 204 });
    return sealAuthResponse(clearSessionCookie(res, env.APP_URL));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.logout.failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
