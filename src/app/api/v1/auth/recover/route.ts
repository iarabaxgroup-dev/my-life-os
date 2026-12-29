import { NextResponse } from "next/server";
import { toHttpError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { clearSessionCookie, sealAuthResponse } from "@/server/auth/http-cookie";
import { recoverWithCode } from "@/server/auth/recovery";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/v1/auth/recover — restablece contraseña con código de un uso e invalida sesiones. */
export async function POST(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertApiMutation(req.headers, env.APP_URL);
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    await recoverWithCode(prisma, body, { ip });
    const res = NextResponse.json({ ok: true }, { status: 200 });
    return sealAuthResponse(clearSessionCookie(res, env.APP_URL));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.recovery.failed", { error: (err as Error)?.name });
    return sealAuthResponse(NextResponse.json(body, { status, headers }));
  }
}
