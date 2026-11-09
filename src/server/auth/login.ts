// Login (F1-04, D-028, D-033). Una sola política, la que está guardada en la cuenta.
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { RateLimitError, UnauthenticatedError, ValidationError } from "@/core/errors";
import { logger as defaultLogger, type Logger } from "@/core/logger";
import {
  checkStoredPassword,
  passwordRejectionMessage,
  rejectedByAllPolicies,
} from "./password-policy";
import { emailSchema, passwordSchema } from "./register";
import {
  decrementRateLimit,
  incrementRateLimit,
  loginIdentityKey,
  loginIpKey,
  overLimit,
  retryAfterSeconds,
} from "./rate-limit";
import { createSession, sanitizeUserAgent, type CreatedSession } from "./session";

/** El tope de abuso es el de la cadena recibida. La política de la cuenta se aplica después. */
export const loginSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;

export const INVALID_CREDENTIALS = "Credenciales no válidas";

export interface LoginResult {
  user: { id: string; email: string; displayName: string };
  session: CreatedSession;
}

export function parseLoginInput(input: unknown): LoginInput {
  const r = loginSchema.safeParse(input);
  if (!r.success) throw ValidationError.fromZod(r.error.issues, "Datos de acceso no válidos");
  // Si ninguna política podría aceptar la cadena, el 400 no depende de la cuenta.
  if (rejectedByAllPolicies(r.data.password)) {
    throw new ValidationError("Datos de acceso no válidos", {
      details: [
        {
          path: ["password"],
          code: "custom",
          message: passwordRejectionMessage(r.data.password),
        },
      ],
    });
  }
  return r.data;
}

/**
 * Credenciales correctas → sesión nueva. Correo desconocido, contraseña mala, usuario
 * desactivado o borrado: el mismo 401, después de un Argon2id. El 5.º fallo sigue siendo
 * 401; el siguiente, en la misma ventana, es 429 y ya no calcula Argon2.
 */
export async function loginUser(
  db: PrismaClient,
  input: unknown,
  ctx: { ip: string; userAgent: string | null; now?: Date; log?: Logger },
): Promise<LoginResult> {
  const data = parseLoginInput(input);
  const now = ctx.now ?? new Date();
  const log = ctx.log ?? defaultLogger;
  const ipKey = loginIpKey(ctx.ip);
  // Misma clave para el correo normalizado, haya fila o no (CR-48-1). No se registra el correo.
  const identityKey = loginIdentityKey(data.email);

  const ipCount = await incrementRateLimit(db, ipKey, now);
  if (overLimit(ipCount)) {
    log.warn("auth.login.rejected", { reason: "rate_limited" });
    throw new RateLimitError(retryAfterSeconds(now));
  }

  const identityCount = await incrementRateLimit(db, identityKey, now);
  if (overLimit(identityCount)) {
    log.warn("auth.login.rejected", { reason: "rate_limited" });
    throw new RateLimitError(retryAfterSeconds(now));
  }

  const user = await db.user.findUnique({ where: { email: data.email } });

  // Marca ausente o distinta de raw/nfc: un solo verify de relleno, sin probar las dos formas.
  const passwordOk = await checkStoredPassword(
    user?.passwordHash ?? "",
    data.password,
    user ? user.passwordNormalization : null,
  );
  const allowed =
    user !== null && user.deletedAt === null && user.status === "active" && passwordOk;
  if (!allowed || !user) {
    await db.auditLog.create({
      data: {
        userId: user?.id ?? null,
        action: "auth.login.failure",
        entityType: "User",
        entityId: user?.id ?? null,
        ip: ctx.ip,
        metadata: { reason: "invalid_credentials" },
      },
    });
    log.warn("auth.login.rejected", { reason: "invalid_credentials" });
    throw new UnauthenticatedError(INVALID_CREDENTIALS);
  }

  const session = await db.$transaction(async (tx) => {
    await decrementRateLimit(tx, ipKey, now);
    await decrementRateLimit(tx, identityKey, now);
    // D-033: entrar no cambia la marca raw/nfc. El cambio de contraseña (F1-08) pondrá nfc.
    await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
    const created = await createSession(tx, {
      userId: user.id,
      ip: ctx.ip,
      userAgent: sanitizeUserAgent(ctx.userAgent),
      now,
    });
    const space = await tx.space.findFirst({
      where: { ownerId: user.id, type: "personal" },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        userId: user.id,
        spaceId: space?.id ?? null,
        action: "auth.login.success",
        entityType: "Session",
        entityId: created.sessionId,
        ip: ctx.ip,
        metadata: {},
      },
    });
    return created;
  });

  log.info("auth.login", { userId: user.id, sessionId: session.sessionId });
  return {
    user: { id: user.id, email: user.email, displayName: user.displayName },
    session,
  };
}
