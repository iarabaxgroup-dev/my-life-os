import { NextResponse } from "next/server";
import { toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { clientContext } from "@/server/auth/client-ip";
import { registerFirstUser } from "@/server/auth/register";
import { setupTokenStore } from "@/server/auth/setup-token";
import { consumeRegisterAttempt } from "@/server/auth/rate-limit";
import { createSession, SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { assertSameOrigin } from "@/server/http/same-origin";

export const runtime = "nodejs";

/** POST /api/v1/auth/register — primer usuario (F1-03). Con invitación: F1-09 (hoy 403). */
export async function POST(req: Request): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertSameOrigin(req.headers, env.APP_URL);
    const ctx = clientContext(req, env.TRUSTED_PROXY);
    await consumeRegisterAttempt(prisma, ctx.ip);
    const body = await readJsonBody(req);
    const user = await registerFirstUser(prisma, body, logger, setupTokenStore, { ip: ctx.ip });
    const token = await createSession(prisma, {
      userId: user.id,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
    const res = NextResponse.json(
      { user: { id: user.id, email: user.email, displayName: user.displayName } },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(env.APP_URL));
    return res;
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    // Solo el tipo del error: nunca el cuerpo de la petición.
    if (status >= 500) logger.error("auth.register.failed", { error: (err as Error)?.name });
    return NextResponse.json(body, { status, headers });
  }
}
