// Solo servidor. Login (F1-04, D-028, D-033).
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { UnauthenticatedError, ValidationError } from "@/core/errors";
import { logger as defaultLogger, type Logger } from "@/core/logger";
import { hasNoControlChars } from "@/core/validation/text";
import { dummyPasswordHash, verifyPassword } from "./password";
import {
  LOGIN_MAX_FAILURES,
  assertUnderLimit,
  clearLimits,
  loginEmailKey,
  loginIpKey,
  recordFailures,
} from "./rate-limit";
import { createSession, type SessionUser } from "./session";
import { PASSWORD_MAX } from "./register";

/** Mismo texto si el correo no existe, la contraseña no vale o la cuenta no está activa. */
export const INVALID_CREDENTIALS = "El correo o la contraseña no son correctos";

const loginSchema = z.strictObject({
  email: z
    .string({ error: "El correo es obligatorio" })
    .trim()
    .toLowerCase()
    .max(254, "El correo es demasiado largo")
    .refine(hasNoControlChars, "El correo contiene caracteres no permitidos")
    .pipe(z.email({ error: "El correo no es válido" })),
  password: z
    .string({ error: "La contraseña es obligatoria" })
    .min(1, "La contraseña es obligatoria")
    .max(PASSWORD_MAX, `La contraseña no puede superar ${PASSWORD_MAX} caracteres`)
    .refine(hasNoControlChars, "La contraseña contiene caracteres no permitidos"),
});

export interface LoginContext {
  ip: string | null;
  userAgent: string | null;
}

export interface LoginResult {
  token: string;
  user: Pick<SessionUser, "id" | "email" | "displayName">;
}

function loginKeys(email: string, ip: string | null): string[] {
  const keys = [loginEmailKey(email)];
  if (ip !== null) keys.push(loginIpKey(ip));
  return keys;
}

/**
 * Comprueba correo y contraseña y abre una sesión.
 * El límite se mira antes de Argon2. Un correo inexistente verifica un hash ficticio
 * para no responder más rápido que un correo real.
 */
export async function loginUser(
  db: PrismaClient,
  input: unknown,
  ctx: LoginContext,
  log: Logger = defaultLogger,
): Promise<LoginResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de acceso no válidos");
  }
  const data = parsed.data;
  const keys = loginKeys(data.email, ctx.ip);
  await assertUnderLimit(db, keys, LOGIN_MAX_FAILURES);

  const user = await db.user.findUnique({ where: { email: data.email } });
  const hash = user?.passwordHash ?? (await dummyPasswordHash());
  const passwordOk = await verifyPassword(hash, data.password);
  const usable = user !== null && user.deletedAt === null && user.status === "active" && passwordOk;

  if (!usable || user === null) {
    await recordFailures(db, keys);
    await db.auditLog.create({
      data: {
        userId: user?.id ?? null,
        action: "auth.login.failed",
        ip: ctx.ip,
        metadata: { reason: "invalid_credentials" },
      },
    });
    log.warn("auth.login.failed", { userId: user?.id ?? null });
    throw new UnauthenticatedError(INVALID_CREDENTIALS);
  }

  await clearLimits(db, keys);
  const token = await createSession(db, {
    userId: user.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await db.auditLog.create({
    data: {
      userId: user.id,
      action: "auth.login",
      entityType: "User",
      entityId: user.id,
      ip: ctx.ip,
      metadata: {},
    },
  });
  log.info("auth.login", { userId: user.id });
  return {
    token,
    user: { id: user.id, email: user.email, displayName: user.displayName },
  };
}
