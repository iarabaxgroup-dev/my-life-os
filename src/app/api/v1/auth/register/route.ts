import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { RateLimitError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { attachSessionCookie, sealAuthResponse } from "@/server/auth/http-cookie";
import {
  incrementRateLimit,
  overLimit,
  registerIpKey,
  retryAfterSeconds,
} from "@/server/auth/rate-limit";
import { parseRegisterInput, registerFirstUser } from "@/server/auth/register";
import { createSession, sanitizeUserAgent } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { clientIpFrom } from "@/server/http/request-ip";
import { readJsonBody } from "@/server/http/read-json";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";

/**
 * POST /api/v1/auth/register — primer usuario (F1-03) y, si sale bien, sesión (F1-04).
 * Con invitación: F1-09 (hoy 403). El rate limit cuenta peticiones ya validadas.
 */
export async function POST(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const body = await readJsonBody(req);
    // 400 antes del contador: un JSON inválido no gasta el cupo ni Argon2.
    parseRegisterInput(body);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const now = new Date();
    const count = await incrementRateLimit(prisma, registerIpKey(ip), now);
    if (overLimit(count)) throw new RateLimitError(retryAfterSeconds(now));

    const user = await registerFirstUser(prisma, body, logger, undefined, { clientIp: ip });
    const session = await createSession(prisma, {
      userId: user.id,
      ip,
      userAgent: sanitizeUserAgent(req.headers.get("user-agent")),
    });
    logger.info("auth.session.created", { userId: user.id, sessionId: session.sessionId });
    const res = NextResponse.json(
      { user: { id: user.id, email: user.email, displayName: user.displayName } },
      { status: 201 },
    );
    return sealAuthResponse(attachSessionCookie(res, session.token, env.APP_URL));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    // Solo el tipo del error: nunca el cuerpo de la petición.
    if (status >= 500) logger.error("auth.register.failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
