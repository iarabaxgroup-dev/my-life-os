import { NextResponse } from "next/server";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { getProfile, updateProfile } from "@/server/auth/account";
import { sealAuthResponse } from "@/server/auth/http-cookie";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/auth/me — perfil, preferencias y espacios del usuario autenticado. */
export async function GET(req: Request): Promise<NextResponse> {
  try {
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const profile = await getProfile(prisma, session.userId);
    return sealAuthResponse(NextResponse.json(profile, { status: 200 }));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.me.get_failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}

/** PATCH /api/v1/auth/me — actualiza el nombre visible del usuario autenticado. */
export async function PATCH(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const user = await updateProfile(prisma, session.userId, body, { ip });
    return sealAuthResponse(NextResponse.json({ user }, { status: 200 }));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.me.patch_failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
