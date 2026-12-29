import { NextResponse } from "next/server";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { revokeSessionById } from "@/server/auth/account";
import { clearSessionCookie, sealAuthResponse } from "@/server/auth/http-cookie";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** DELETE /api/v1/auth/sessions/:id — cierra una sesión concreta del usuario autenticado. */
export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const { id } = await context.params;
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const result = await revokeSessionById(prisma, session.userId, id, session.sessionId, { ip });
    const res = NextResponse.json(
      { ok: true, revokedId: result.revokedId, revokedCurrent: result.revokedCurrent },
      { status: 200 },
    );
    return sealAuthResponse(result.revokedCurrent ? clearSessionCookie(res, env.APP_URL) : res);
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.session.revoke_failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
