import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { sealAuthResponse } from "@/server/auth/http-cookie";
import { createInvitation, listInvitations, requireAdminRole } from "@/server/auth/invitations";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/admin/invitations — lista invitaciones (solo admin, sin tokenHash). */
export async function GET(req: Request): Promise<NextResponse> {
  try {
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    requireAdminRole(session);
    const invitations = await listInvitations(prisma);
    return sealAuthResponse(NextResponse.json({ invitations }, { status: 200 }));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500)
      logger.error("auth.invitations.list_failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}

/** POST /api/v1/admin/invitations — crea una invitación y devuelve el token una sola vez. */
export async function POST(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    requireAdminRole(session);
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const created = await createInvitation(prisma, session.userId, body, { ip }, logger);
    return sealAuthResponse(
      NextResponse.json({ invitation: created.invitation, token: created.token }, { status: 201 }),
    );
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500)
      logger.error("auth.invitations.create_failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
