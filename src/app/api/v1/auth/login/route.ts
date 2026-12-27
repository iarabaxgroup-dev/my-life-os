import { NextResponse } from "next/server";
import { toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { attachSessionCookie, sealAuthResponse } from "@/server/auth/http-cookie";
import { loginUser } from "@/server/auth/login";
import { sanitizeUserAgent } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { writeAppearanceCookies } from "@/server/preferences/appearance-cookies";
import { loadPreferences } from "@/server/preferences/preferences";
import { clientIpFrom } from "@/server/http/request-ip";
import { readJsonBody } from "@/server/http/read-json";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";

/** POST /api/v1/auth/login — cookie de sesión. El token no va en el JSON. */
export async function POST(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const result = await loginUser(prisma, body, {
      ip,
      userAgent: sanitizeUserAgent(req.headers.get("user-agent")),
    });
    const res = NextResponse.json(
      {
        user: {
          id: result.user.id,
          email: result.user.email,
          displayName: result.user.displayName,
        },
      },
      { status: 200 },
    );
    // F1-12: la BD manda; las cookies de apariencia se rehacen al entrar. Si esa lectura
    // falla, el login sigue (las cookies son solo caché para pintar).
    try {
      writeAppearanceCookies(
        res.cookies,
        await loadPreferences(prisma, { userId: result.user.id }),
        env.APP_URL,
      );
    } catch (err) {
      logger.error("auth.login.appearance_sync_failed", { error: (err as Error)?.name });
    }
    return sealAuthResponse(attachSessionCookie(res, result.session.token, env.APP_URL));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.login.failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
