// F1-08: perfil del usuario autenticado, cambio de contraseña (con rotación de sesión) y sesiones activas.
import type { PrismaClient, SpaceRole, SpaceType } from "@prisma/client";
import { z } from "zod";
import {
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
} from "@/core/errors";
import { logger as defaultLogger, type Logger } from "@/core/logger";
import { isCleanDisplayText } from "@/core/validation/text";
import { loadPreferences, type Preferences } from "@/server/preferences/preferences";
import { accountAcceptsSession, lockAccountRow } from "./account-row";
import { BreachCheckError, isPasswordBreached } from "./breached-password";
import { INVALID_CREDENTIALS } from "./login";
import { hashPassword } from "./password";
import {
  checkStoredPassword,
  passwordRejectionMessage,
  preparePassword,
  rejectedByAllPolicies,
} from "./password-policy";
import {
  decrementRateLimit,
  incrementRateLimit,
  overLimit,
  passwordChangeIpKey,
  passwordChangeUserKey,
  retryAfterSeconds,
} from "./rate-limit";
import { passwordSchema } from "./register";
import { createSession, sanitizeUserAgent } from "./session";

const BREACH_REJECTED =
  "Elige otra contraseña: es demasiado común o ha aparecido en una filtración";
const BREACH_UNAVAILABLE = "No se ha podido comprobar la contraseña. Inténtalo más tarde";

export const displayNameSchema = z
  .string({ error: "El nombre es obligatorio" })
  .trim()
  .min(1, "El nombre es obligatorio")
  .max(80, "El nombre no puede superar 80 caracteres")
  .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos");

export const updateProfileSchema = z.strictObject({
  displayName: displayNameSchema,
});

export const changePasswordSchema = z.strictObject({
  currentPassword: passwordSchema,
  newPassword: passwordSchema,
});

export const revokeSessionsSchema = z.strictObject({
  scope: z.enum(["others", "all"]).default("others"),
});

const uuidSchema = z.uuid();

export interface ProfileSnapshot {
  user: {
    id: string;
    email: string;
    displayName: string;
    instanceRole: "admin" | "user";
  };
  preferences: Preferences;
  spaces: {
    id: string;
    name: string;
    type: SpaceType;
    role: SpaceRole;
  }[];
}

/** Lee perfil, preferencias y espacios del usuario autenticado (GET /api/v1/auth/me). */
export async function getProfile(db: PrismaClient, userId: string): Promise<ProfileSnapshot> {
  const [user, preferences, memberships] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        instanceRole: true,
        status: true,
        deletedAt: true,
      },
    }),
    loadPreferences(db, { userId }),
    db.spaceMember.findMany({
      where: { userId, space: { deletedAt: null } },
      select: {
        role: true,
        space: { select: { id: true, name: true, type: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  if (!user || !accountAcceptsSession(user)) throw new UnauthenticatedError();
  return {
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      instanceRole: user.instanceRole,
    },
    preferences,
    spaces: memberships.map((m) => ({
      id: m.space.id,
      name: m.space.name,
      type: m.space.type,
      role: m.role,
    })),
  };
}

export interface UpdatedProfile {
  id: string;
  email: string;
  displayName: string;
  instanceRole: "admin" | "user";
}

/** Actualiza el nombre visible del perfil (PATCH /api/v1/auth/me). Sin baja ni cambio de correo (D-035). */
export async function updateProfile(
  db: PrismaClient,
  userId: string,
  input: unknown,
  ctx: { ip: string | null; log?: Logger },
): Promise<UpdatedProfile> {
  const parsed = updateProfileSchema.safeParse(input);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos no válidos");
  }
  const log = ctx.log ?? defaultLogger;
  const updated = await db.$transaction(async (tx) => {
    const locked = await lockAccountRow(tx, userId);
    if (!accountAcceptsSession(locked)) throw new UnauthenticatedError();
    const row = await tx.user.update({
      where: { id: userId },
      data: { displayName: parsed.data.displayName },
      select: { id: true, email: true, displayName: true, instanceRole: true },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: "auth.profile.updated",
        entityType: "User",
        entityId: userId,
        ip: ctx.ip,
        metadata: { updatedFields: ["displayName"] },
      },
    });
    return row;
  });
  log.info("auth.profile.updated", { userId });
  return updated;
}

export interface ChangePasswordDeps {
  isBreached?: (password: string) => Promise<boolean>;
}

export interface ChangePasswordResult {
  token: string;
  sessionId: string;
  revokedCount: number;
}

function prepareNewPasswordNfc(presented: string): string {
  try {
    return preparePassword(presented, "nfc");
  } catch (err) {
    if (err instanceof ValidationError && Array.isArray(err.details)) {
      throw new ValidationError("Datos no válidos", {
        details: err.details.map((d: Record<string, unknown>) => ({ ...d, path: ["newPassword"] })),
      });
    }
    throw err;
  }
}

async function rejectIfBreachedNewPassword(
  canonicalPassword: string,
  log: Logger,
  deps: ChangePasswordDeps,
): Promise<void> {
  const check = deps.isBreached ?? isPasswordBreached;
  let breached: boolean;
  try {
    breached = await check(canonicalPassword);
  } catch (err) {
    log.warn("auth.password.breach_check_failed", {
      reason: err instanceof BreachCheckError ? "unavailable" : "error",
    });
    throw new ValidationError("Datos no válidos", {
      details: [{ path: ["newPassword"], code: "custom", message: BREACH_UNAVAILABLE }],
    });
  }
  if (breached) {
    log.warn("auth.password.rejected", { reason: "breached_password" });
    throw new ValidationError("Datos no válidos", {
      details: [{ path: ["newPassword"], code: "custom", message: BREACH_REJECTED }],
    });
  }
}

/**
 * Cambia la contraseña de la cuenta autenticada (POST /api/v1/auth/password).
 * - Rate limit por IP y userId antes del hashing costoso (D-023).
 * - Verifica `currentPassword` según la marca real de la cuenta (`raw` o `nfc`, sin fallback).
 * - Valida `newPassword` en `nfc` + filtraciones fail-closed (D-033).
 * - En una única transacción: actualiza `passwordHash` + `passwordNormalization: "nfc"`,
 *   revoca todas las sesiones previas y rota la sesión actual para evitar session fixation.
 */
export async function changePassword(
  db: PrismaClient,
  userId: string,
  currentSessionId: string,
  input: unknown,
  ctx: { ip: string; userAgent: string | null; now?: Date; log?: Logger },
  deps: ChangePasswordDeps = {},
): Promise<ChangePasswordResult> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos no válidos");
  }
  if (rejectedByAllPolicies(parsed.data.currentPassword)) {
    throw new ValidationError("Datos no válidos", {
      details: [
        {
          path: ["currentPassword"],
          code: "custom",
          message: passwordRejectionMessage(parsed.data.currentPassword),
        },
      ],
    });
  }

  const now = ctx.now ?? new Date();
  const log = ctx.log ?? defaultLogger;
  const ipKey = passwordChangeIpKey(ctx.ip);
  const userKey = passwordChangeUserKey(userId);

  if (overLimit(await incrementRateLimit(db, ipKey, now))) {
    log.warn("auth.password.rejected", { reason: "rate_limited" });
    throw new RateLimitError(retryAfterSeconds(now));
  }
  if (overLimit(await incrementRateLimit(db, userKey, now))) {
    log.warn("auth.password.rejected", { reason: "rate_limited" });
    throw new RateLimitError(retryAfterSeconds(now));
  }

  const user = await db.user.findUnique({ where: { id: userId } });
  const currentOk = await checkStoredPassword(
    user?.passwordHash ?? "",
    parsed.data.currentPassword,
    user ? user.passwordNormalization : null,
  );
  if (!user || !accountAcceptsSession(user) || !currentOk) {
    await db.auditLog.create({
      data: {
        userId: user?.id ?? null,
        action: "auth.password.change_failure",
        entityType: "User",
        entityId: user?.id ?? null,
        ip: ctx.ip,
        metadata: { reason: "invalid_credentials" },
      },
    });
    log.warn("auth.password.rejected", { reason: "invalid_credentials" });
    throw new UnauthenticatedError(INVALID_CREDENTIALS);
  }

  const canonicalNew = prepareNewPasswordNfc(parsed.data.newPassword);
  await rejectIfBreachedNewPassword(canonicalNew, log, deps);
  const newPasswordHash = await hashPassword(canonicalNew);

  const result = await db.$transaction(async (tx) => {
    const locked = await lockAccountRow(tx, user.id);
    if (!accountAcceptsSession(locked)) throw new UnauthenticatedError(INVALID_CREDENTIALS);

    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: newPasswordHash, passwordNormalization: "nfc" },
    });
    const deleted = await tx.session.deleteMany({ where: { userId: user.id } });
    const rotated = await createSession(tx, {
      userId: user.id,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      now,
    });
    await decrementRateLimit(tx, ipKey, now);
    await decrementRateLimit(tx, userKey, now);
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "auth.password.changed",
        entityType: "User",
        entityId: user.id,
        ip: ctx.ip,
        metadata: {
          revokedCount: deleted.count,
          previousSessionId: currentSessionId,
          rotatedSessionId: rotated.sessionId,
        },
      },
    });
    return { token: rotated.token, sessionId: rotated.sessionId, revokedCount: deleted.count };
  });

  log.info("auth.password.changed", { userId: user.id, revokedCount: result.revokedCount });
  return result;
}

export interface ActiveSessionView {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

/** Lista únicamente sesiones vigentes del usuario autenticado (nunca `tokenHash`). */
export async function listActiveSessions(
  db: PrismaClient,
  userId: string,
  currentSessionId: string,
  now: Date = new Date(),
): Promise<ActiveSessionView[]> {
  const rows = await db.session.findMany({
    where: { userId, expiresAt: { gt: now } },
    orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      ip: true,
      userAgent: true,
      createdAt: true,
      lastSeenAt: true,
      expiresAt: true,
    },
  });
  return rows.map((row) => ({
    id: row.id,
    ip: row.ip,
    userAgent: sanitizeUserAgent(row.userAgent),
    createdAt: row.createdAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    isCurrent: row.id === currentSessionId,
  }));
}

export interface RevokeOneSessionResult {
  revokedId: string;
  revokedCurrent: boolean;
}

/** Revoca una sesión concreta del usuario autenticado (404 genérico si no existe o es ajena). */
export async function revokeSessionById(
  db: PrismaClient,
  userId: string,
  sessionId: string,
  currentSessionId: string,
  ctx: { ip: string | null; log?: Logger },
): Promise<RevokeOneSessionResult> {
  if (!uuidSchema.safeParse(sessionId).success) {
    throw new NotFoundError("Sesión no encontrada");
  }
  const log = ctx.log ?? defaultLogger;
  const revokedCurrent = sessionId === currentSessionId;
  await db.$transaction(async (tx) => {
    const deleted = await tx.session.deleteMany({
      where: { id: sessionId, userId },
    });
    if (deleted.count !== 1) throw new NotFoundError("Sesión no encontrada");
    await tx.auditLog.create({
      data: {
        userId,
        action: "auth.session.revoked",
        entityType: "Session",
        entityId: sessionId,
        ip: ctx.ip,
        metadata: { isCurrent: revokedCurrent },
      },
    });
  });
  log.info("auth.session.revoked", { userId, revokedCurrent });
  return { revokedId: sessionId, revokedCurrent };
}

export interface RevokeSessionsResult {
  scope: "others" | "all";
  revokedCount: number;
  revokedCurrent: boolean;
}

/** Revoca todas las demás sesiones (`scope: "others"`) o todas incluida la actual (`scope: "all"`). */
export async function revokeSessions(
  db: PrismaClient,
  userId: string,
  currentSessionId: string,
  input: unknown,
  ctx: { ip: string | null; log?: Logger },
): Promise<RevokeSessionsResult> {
  const parsed = revokeSessionsSchema.safeParse(input);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos no válidos");
  }
  const scope = parsed.data.scope;
  const log = ctx.log ?? defaultLogger;
  const revokedCount = await db.$transaction(async (tx) => {
    const deleted = await tx.session.deleteMany({
      where: scope === "all" ? { userId } : { userId, id: { not: currentSessionId } },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: "auth.sessions.revoked",
        entityType: "User",
        entityId: userId,
        ip: ctx.ip,
        metadata: { scope, revokedCount: deleted.count },
      },
    });
    return deleted.count;
  });
  log.info("auth.sessions.revoked", { userId, scope, revokedCount });
  return { scope, revokedCount, revokedCurrent: scope === "all" };
}
