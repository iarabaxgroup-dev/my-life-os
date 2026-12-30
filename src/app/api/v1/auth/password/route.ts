import { NextResponse } from "next/server";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { changePassword } from "@/server/auth/account";
import { attachSessionCookie, sealAuthResponse } from "@/server/auth/http-cookie";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/v1/auth/password — cambia contraseña, revoca sesiones previas y rota la actual. */
export async function POST(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const userAgent = req.headers.get("user-agent");
    const result = await changePassword(prisma, session.userId, session.sessionId, body, {
      ip,
      userAgent,
    });
    const res = NextResponse.json({ ok: true, revokedCount: result.revokedCount }, { status: 200 });
    return sealAuthResponse(attachSessionCookie(res, result.token, env.APP_URL));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.password.failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
