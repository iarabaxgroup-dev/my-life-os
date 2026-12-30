import type { FileKind } from "@prisma/client";
import { NextResponse } from "next/server";
import { getEnv } from "@/core/env";
import { RateLimitError, UnauthenticatedError, ValidationError, toHttpError } from "@/core/errors";
import { LocalFileStorage, uploadFile } from "@/core/files";
import { logger } from "@/core/logger";
import {
  fileUploadIpKey,
  fileUploadUserKey,
  incrementRateLimit,
  overUploadLimit,
  retryAfterSeconds,
} from "@/server/auth/rate-limit";
import { readSession, sessionTokenFromRequest } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { clientIpFrom } from "@/server/http/request-ip";
import { assertMultipartApiMutation } from "@/server/http/same-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function privateNoStore(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("X-Content-Type-Options", "nosniff");
  return res;
}

/** POST /api/v1/files — subida multipart segura con verificación por magic bytes y sharp (F1-13). */
export async function POST(req: Request): Promise<NextResponse> {
  const env = getEnv();
  try {
    assertMultipartApiMutation(req.headers, env.APP_URL);
    const session = await readSession(prisma, sessionTokenFromRequest(req));
    if (!session) throw new UnauthenticatedError();

    const ip = clientIpFrom(req.headers, env.TRUSTED_PROXY);
    const now = new Date();
    const [ipCount, userCount] = await Promise.all([
      incrementRateLimit(prisma, fileUploadIpKey(ip), now),
      incrementRateLimit(prisma, fileUploadUserKey(session.userId), now),
    ]);
    if (overUploadLimit(ipCount) || overUploadLimit(userCount)) {
      throw new RateLimitError(retryAfterSeconds(now));
    }

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new ValidationError("El cuerpo multipart no es válido");
    }

    const fileEntry = form.get("file");
    const spaceIdEntry = form.get("spaceId");
    const kindEntry = form.get("kind");

    if (!(fileEntry instanceof File)) {
      throw new ValidationError("El campo file es obligatorio");
    }
    if (typeof spaceIdEntry !== "string") {
      throw new ValidationError("El campo spaceId es obligatorio");
    }
    if (kindEntry !== null && typeof kindEntry !== "string") {
      throw new ValidationError("El campo kind no es válido");
    }

    const data = Buffer.from(await fileEntry.arrayBuffer());
    const storage = new LocalFileStorage(env.DATA_DIR);
    const uploaded = await uploadFile(
      prisma,
      storage,
      { userId: session.userId },
      {
        spaceId: spaceIdEntry,
        kind: (kindEntry ?? undefined) as FileKind | undefined,
        originalName: fileEntry.name || "archivo",
        data,
      },
      { ip, maxBytes: env.MAX_UPLOAD_BYTES },
      logger,
    );

    return privateNoStore(NextResponse.json({ file: uploaded }, { status: 201 }));
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    if (status >= 500) logger.error("file.upload_failed", { error: (err as Error)?.name });
    return privateNoStore(NextResponse.json(body, { status, headers }));
  }
}
