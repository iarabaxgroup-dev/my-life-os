import { NextResponse } from "next/server";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { sealAuthResponse } from "@/server/auth/http-cookie";
import { regenerateRecoveryCodes } from "@/server/auth/recovery";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/v1/auth/recovery-codes — regenera 10 códigos de un uso (se muestran una sola vez). */
export async function POST(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const result = await regenerateRecoveryCodes(prisma, session.userId, body, { ip });
    return sealAuthResponse(
      NextResponse.json({ codes: result.codes, count: result.count }, { status: 201 }),
    );
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) {
      logger.error("auth.recovery_codes.failed", { error: (err as Error)?.name });
    }
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
