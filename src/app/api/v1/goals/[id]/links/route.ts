import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/core/env";
import { prisma } from "@/server/db";
import { toHttpError } from "@/core/errors";
import { createGoalLink } from "@/modules/goals";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { clientIpFrom } from "@/server/http/request-ip";
import { readJsonBody } from "@/server/http/read-json";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: RouteContext) {
  try {
    assertApiMutation(req.headers, getEnv().APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Sesión requerida" } },
        { status: 401, headers: NO_STORE },
      );
    }
    const { id } = await ctx.params;
    const body = await readJsonBody(req);
    const result = await createGoalLink(prisma, { userId: session.userId }, id, body, {
      ip: clientIpFrom(req.headers, getEnv().TRUSTED_PROXY),
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json(result, { status: 201, headers: NO_STORE });
  } catch (err) {
    const http = toHttpError(err);
    return NextResponse.json(http.body, { status: http.status, headers: NO_STORE });
  }
}
