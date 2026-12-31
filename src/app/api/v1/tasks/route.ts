import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { logger } from "@/core/logger";
import { createTask, listTasks } from "@/modules/tasks";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { readJsonBody } from "@/server/http/read-json";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function seal<T extends NextResponse>(res: T): T {
  res.headers.set("Cache-Control", "no-store");
  return res;
}

function fail(err: unknown, event: string): NextResponse {
  const { status, body, headers } = toHttpError(err);
  if (status >= 500) logger.error(event, { error: (err as Error)?.name });
  return seal(NextResponse.json(body, { status, headers }));
}

async function sessionUserId(req: Request): Promise<string> {
  const session = await readSession(prisma, sessionTokenFromRequest(req));
  if (!session) throw new UnauthenticatedError();
  return session.userId;
}

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const userId = await sessionUserId(req);
    const sp = new URL(req.url).searchParams;
    const result = await listTasks(
      prisma,
      { userId },
      {
        status: sp.get("status") ?? undefined,
        priority: sp.get("priority") ?? undefined,
        projectId: sp.get("projectId") ?? undefined,
        categoryId: sp.get("categoryId") ?? undefined,
        tagId: sp.get("tagId") ?? undefined,
        parentId: sp.get("parentId") ?? undefined,
        q: sp.get("q") ?? undefined,
      },
    );
    return seal(NextResponse.json(result));
  } catch (err) {
    return fail(err, "tasks.list.failed");
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const env = getEnv();
    assertApiMutation(req.headers, env.APP_URL);
    const userId = await sessionUserId(req);
    const body = await readJsonBody(req);
    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const result = await createTask(prisma, { userId }, body, { ip });
    return seal(NextResponse.json(result, { status: 201 }));
  } catch (err) {
    return fail(err, "tasks.create.failed");
  }
}
