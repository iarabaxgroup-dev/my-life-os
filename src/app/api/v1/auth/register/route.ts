import { NextResponse } from "next/server";
import { toHttpError, ValidationError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { logger } from "@/core/logger";
import { registerFirstUser } from "@/server/auth/register";
import { prisma } from "@/server/db";
import { assertSameOrigin } from "@/server/http/same-origin";

export const runtime = "nodejs";

/** POST /api/v1/auth/register — primer usuario (F1-03). Con invitación: F1-09 (hoy 403). */
export async function POST(req: Request): Promise<NextResponse> {
  try {
    assertSameOrigin(req.headers, getEnv().APP_URL);
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new ValidationError("El cuerpo debe ser JSON");
    }
    const user = await registerFirstUser(prisma, body);
    // TODO(F1-04): crear la sesión y devolver la cookie aquí.
    return NextResponse.json(
      { user: { id: user.id, email: user.email, displayName: user.displayName } },
      { status: 201 },
    );
  } catch (err) {
    const { status, body, headers } = toHttpError(err);
    // Solo el tipo del error: nunca el cuerpo de la petición.
    if (status >= 500) logger.error("auth.register.failed", { error: (err as Error)?.name });
    return NextResponse.json(body, { status, headers });
  }
}
