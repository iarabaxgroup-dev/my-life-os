import { NextResponse } from "next/server";
import { toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { clearSessionCookie, sealAuthResponse } from "@/server/auth/http-cookie";
import { clearAppearanceCookies } from "@/server/preferences/appearance-cookies";
import { revokeSessionByToken, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";

/**
 * POST /api/v1/auth/logout — borra la sesión de esta cookie y la caduca.
 * También caduca las cookies de apariencia (CR59-3), para no dejar el tema
 * del último usuario en un navegador compartido. Sin cookie, o con una ya
 * revocada, responde igual (204): no dice si existía.
 */
export async function POST(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    await revokeSessionByToken(prisma, sessionTokenFromRequest(req), { ip });
    const res = new NextResponse(null, { status: 204 });
    clearSessionCookie(res, env.APP_URL);
    clearAppearanceCookies(res.cookies, env.APP_URL);
    return sealAuthResponse(res);
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.logout.failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
