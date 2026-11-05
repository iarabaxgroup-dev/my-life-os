import { NextResponse } from "next/server";
import { toHttpError, UnauthenticatedError } from "@/core/errors";
import { logger } from "@/core/logger";
import { findSessionByToken, readCookie, SESSION_COOKIE } from "@/server/auth/session";
import { prisma } from "@/server/db";

export const runtime = "nodejs";

/** GET /api/v1/auth/me — usuario de la cookie y sus espacios. */
export async function GET(req: Request): Promise<NextResponse> {
  try {
    const token = readCookie(req.headers.get("cookie"), SESSION_COOKIE);
    const session = token ? await findSessionByToken(prisma, token) : null;
    if (!session) throw new UnauthenticatedError();
    const memberships = await prisma.spaceMember.findMany({
      where: { userId: session.user.id },
      select: { role: true, space: { select: { id: true, name: true, type: true } } },
    });
    return NextResponse.json(
      {
        user: session.user,
        spaces: memberships.map((m) => ({
          id: m.space.id,
          name: m.space.name,
          type: m.space.type,
          role: m.role,
        })),
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("auth.me.failed", { error: (err as Error)?.name });
    return NextResponse.json(body, { status, headers });
  }
}
