import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { UnauthenticatedError, toHttpError } from "@/core/errors";
import { downloadFile, LocalFileStorage } from "@/core/files";
import { logger } from "@/core/logger";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/files/:id — descarga autorizada por Space (D-022), con nosniff y private, no-store. */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const env = getEnv();
  try {
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();
    const { id } = await context.params;
    const storage = new LocalFileStorage(env.DATA_DIR);
    const file = await downloadFile(prisma, storage, { userId: session.userId }, id);
    return new NextResponse(new Uint8Array(file.data), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.sizeBytes),
        "Content-Disposition": file.contentDisposition,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("file.download_failed", { error: (err as Error)?.name });
    const res = NextResponse.json(body, { status, headers });
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("X-Content-Type-Options", "nosniff");
    return res;
  }
}
