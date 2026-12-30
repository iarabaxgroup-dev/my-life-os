import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { sealAuthResponse } from "@/server/auth/http-cookie";
import { requireAdminRole, revokeInvitation } from "@/server/auth/invitations";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** DELETE /api/v1/admin/invitations/:id — revoca (borra) una invitación pendiente (solo admin). */
export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    requireAdminRole(session);
    const { id } = await context.params;
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const result = await revokeInvitation(prisma, session.userId, id, { ip }, logger);
    return sealAuthResponse(
      NextResponse.json({ ok: true, revokedId: result.revokedId }, { status: 200 }),
    );
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500)
      logger.error("auth.invitations.revoke_failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
