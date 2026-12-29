import { NextResponse } from "next/server";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { listActiveSessions, revokeSessions } from "@/server/auth/account";
import { clearSessionCookie, sealAuthResponse } from "@/server/auth/http-cookie";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/auth/sessions — lista sesiones vigentes del usuario autenticado. */
export async function GET(req: Request): Promise<NextResponse> {
  try {
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const sessions = await listActiveSessions(prisma, session.userId, session.sessionId);
    return sealAuthResponse(NextResponse.json({ sessions }, { status: 200 }));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.sessions.list_failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}

/** DELETE /api/v1/auth/sessions — cierra otras sesiones (`scope: "others"`) o todas (`scope: "all"`). */
export async function DELETE(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const result = await revokeSessions(prisma, session.userId, session.sessionId, body, { ip });
    const res = NextResponse.json(
      { ok: true, scope: result.scope, revokedCount: result.revokedCount },
      { status: 200 },
    );
    return sealAuthResponse(result.revokedCurrent ? clearSessionCookie(res, env.APP_URL) : res);
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.sessions.revoke_failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
