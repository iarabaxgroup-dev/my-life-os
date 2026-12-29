// F1-07: códigos de recuperación de un solo uso y restablecimiento de contraseña (API + CLI).
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import {
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
} from "@/core/errors";
import { logger as defaultLogger, type Logger } from "@/core/logger";
import { accountAcceptsSession, lockAccountRow } from "./account-row";
import { BreachCheckError, isPasswordBreached } from "./breached-password";
import { INVALID_CREDENTIALS } from "./login";
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from "./password";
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
  recoverIdentityKey,
  recoverIpKey,
  recoveryCodesIpKey,
  recoveryCodesUserKey,
  retryAfterSeconds,
} from "./rate-limit";
import { emailSchema, passwordSchema } from "./register";

/** Número de códigos de un uso generados por cuenta (DATABASE_SCHEMA). */
export const RECOVERY_CODE_COUNT = 10;

/** Alfabeto Base32 de Crockford (32 símbolos, sin I/L/O/U): 5 bits exactos por símbolo. */
const RECOVERY_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** 20 símbolos × 5 bits = 100 bits de entropía CSPRNG por código. */
export const RECOVERY_CODE_LENGTH = 20;
const NORMALIZED_CODE_RE = /^[0-9A-HJKMNP-TV-Z]{20}$/;

/** Mensaje genérico ante correo inexistente, cuenta inactiva o código inválido/usado (D-028). */
export const INVALID_RECOVERY = "Credenciales o código de recuperación no válidos";

const BREACH_REJECTED =
  "Elige otra contraseña: es demasiado común o ha aparecido en una filtración";
const BREACH_UNAVAILABLE = "No se ha podido comprobar la contraseña. Inténtalo más tarde";

/** Normaliza la entrada del usuario: quita espacios/guiones y pasa a mayúsculas. */
export function normalizeRecoveryCode(input: string): string {
  return input
    .trim()
    .replace(/[\s-]+/g, "")
    .toUpperCase();
}

export function isValidNormalizedRecoveryCode(normalized: string): boolean {
  return NORMALIZED_CODE_RE.test(normalized);
}

/** Formatea 20 símbolos como `XXXXX-XXXXX-XXXXX-XXXXX`. */
export function formatRecoveryCode(normalized: string): string {
  return `${normalized.slice(0, 5)}-${normalized.slice(5, 10)}-${normalized.slice(10, 15)}-${normalized.slice(15, 20)}`;
}

/** Genera `count` códigos únicos con CSPRNG (sin sesgo de módulo: 32 divide a 256). */
export function generateRecoveryCodesPlaintext(count: number = RECOVERY_CODE_COUNT): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  while (codes.length < count) {
    const bytes = randomBytes(RECOVERY_CODE_LENGTH);
    let raw = "";
    for (let i = 0; i < RECOVERY_CODE_LENGTH; i++) {
      // eslint-disable-next-line security/detect-object-injection -- índice acotado 0..19 y 0..31
      raw += RECOVERY_CODE_ALPHABET[(bytes[i] ?? 0) & 31];
    }
    if (seen.has(raw)) continue;
    seen.add(raw);
    codes.push(formatRecoveryCode(raw));
  }
  return codes;
}

export const regenerateRecoveryCodesSchema = z.strictObject({
  currentPassword: passwordSchema,
});

export const recoverSchema = z.strictObject({
  email: emailSchema,
  recoveryCode: z
    .string({ error: "El código de recuperación es obligatorio" })
    .trim()
    .min(1, "El código de recuperación es obligatorio")
    .max(128, "El código de recuperación es demasiado largo"),
  newPassword: passwordSchema,
});

export const cliResetPasswordSchema = z.strictObject({
  email: emailSchema,
  newPassword: passwordSchema,
});

export interface RecoveryDeps {
  isBreached?: (password: string) => Promise<boolean>;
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
  deps: RecoveryDeps,
): Promise<void> {
  const check = deps.isBreached ?? isPasswordBreached;
  let breached: boolean;
  try {
    breached = await check(canonicalPassword);
  } catch (err) {
    log.warn("auth.recovery.breach_check_failed", {
      reason: err instanceof BreachCheckError ? "unavailable" : "error",
    });
    throw new ValidationError("Datos no válidos", {
      details: [{ path: ["newPassword"], code: "custom", message: BREACH_UNAVAILABLE }],
    });
  }
  if (breached) {
    log.warn("auth.recovery.rejected", { reason: "breached_password" });
    throw new ValidationError("Datos no válidos", {
      details: [{ path: ["newPassword"], code: "custom", message: BREACH_REJECTED }],
    });
  }
}

/** Cuenta cuántos códigos sin usar le quedan al usuario (lectura para /configuracion). */
export function countUnusedRecoveryCodes(db: PrismaClient, userId: string): Promise<number> {
  return db.recoveryCode.count({ where: { userId, usedAt: null } });
}

export interface RegenerateRecoveryCodesResult {
  codes: string[];
  count: number;
}

/**
 * Regenera los 10 códigos de recuperación de una cuenta autenticada (D-025).
 * Exige la contraseña actual, invalida todos los códigos anteriores en transacción
 * y devuelve los nuevos en claro una única vez.
 */
export async function regenerateRecoveryCodes(
  db: PrismaClient,
  userId: string,
  input: unknown,
  ctx: { ip: string; now?: Date; log?: Logger },
): Promise<RegenerateRecoveryCodesResult> {
  const parsed = regenerateRecoveryCodesSchema.safeParse(input);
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
  const ipKey = recoveryCodesIpKey(ctx.ip);
  const userKey = recoveryCodesUserKey(userId);

  if (overLimit(await incrementRateLimit(db, ipKey, now))) {
    log.warn("auth.recovery_codes.rejected", { reason: "rate_limited" });
    throw new RateLimitError(retryAfterSeconds(now));
  }
  if (overLimit(await incrementRateLimit(db, userKey, now))) {
    log.warn("auth.recovery_codes.rejected", { reason: "rate_limited" });
    throw new RateLimitError(retryAfterSeconds(now));
  }

  const user = await db.user.findUnique({ where: { id: userId } });
  const passwordOk = await checkStoredPassword(
    user?.passwordHash ?? "",
    parsed.data.currentPassword,
    user ? user.passwordNormalization : null,
  );
  if (!user || !accountAcceptsSession(user) || !passwordOk) {
    await db.auditLog.create({
      data: {
        userId: user?.id ?? null,
        action: "auth.recovery_codes.failure",
        entityType: "User",
        entityId: user?.id ?? null,
        ip: ctx.ip,
        metadata: { reason: "invalid_credentials" },
      },
    });
    log.warn("auth.recovery_codes.rejected", { reason: "invalid_credentials" });
    throw new UnauthenticatedError(INVALID_CREDENTIALS);
  }

  const codes = generateRecoveryCodesPlaintext(RECOVERY_CODE_COUNT);
  const hashes = await Promise.all(codes.map((code) => hashPassword(normalizeRecoveryCode(code))));

  try {
    await db.$transaction(async (tx) => {
      const locked = await lockAccountRow(tx, user.id);
      if (!accountAcceptsSession(locked)) throw new UnauthenticatedError(INVALID_CREDENTIALS);
      await tx.recoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.recoveryCode.createMany({
        data: hashes.map((codeHash) => ({ userId: user.id, codeHash })),
      });
      await decrementRateLimit(tx, ipKey, now);
      await decrementRateLimit(tx, userKey, now);
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "auth.recovery_codes.generated",
          entityType: "User",
          entityId: user.id,
          ip: ctx.ip,
          metadata: { count: codes.length },
        },
      });
    });
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      await db.auditLog.create({
        data: {
          userId: user.id,
          action: "auth.recovery_codes.failure",
          entityType: "User",
          entityId: user.id,
          ip: ctx.ip,
          metadata: { reason: "account_inactive" },
        },
      });
      throw err;
    }
    throw err;
  }

  log.info("auth.recovery_codes.generated", { userId: user.id, count: codes.length });
  return { codes, count: codes.length };
}

export interface RecoverResult {
  userId: string;
  revokedSessions: number;
}

/**
 * Restablece la contraseña usando un código de recuperación de un solo uso.
 * - Rate limit por IP e identidad antes del trabajo costoso (D-023).
 * - Valida la nueva contraseña (`nfc` + filtraciones, D-033) antes de tocar la BD para no
 *   consumir códigos ni actuar como oráculo.
 * - Ejecuta exactamente `RECOVERY_CODE_COUNT` verificaciones Argon2id en todos los caminos
 *   para igualar el tiempo y evitar enumeración (D-028).
 * - Consume el código atómicamente (`usedAt IS NULL`), actualiza la contraseña e invalida
 *   todas las sesiones activas en una única transacción.
 */
export async function recoverWithCode(
  db: PrismaClient,
  input: unknown,
  ctx: { ip: string; now?: Date; log?: Logger },
  deps: RecoveryDeps = {},
): Promise<RecoverResult> {
  const parsed = recoverSchema.safeParse(input);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos no válidos");
  }

  const now = ctx.now ?? new Date();
  const log = ctx.log ?? defaultLogger;
  const ipKey = recoverIpKey(ctx.ip);
  const identityKey = recoverIdentityKey(parsed.data.email);

  if (overLimit(await incrementRateLimit(db, ipKey, now))) {
    log.warn("auth.recovery.rejected", { reason: "rate_limited" });
    throw new RateLimitError(retryAfterSeconds(now));
  }
  if (overLimit(await incrementRateLimit(db, identityKey, now))) {
    log.warn("auth.recovery.rejected", { reason: "rate_limited" });
    throw new RateLimitError(retryAfterSeconds(now));
  }

  // Validar la nueva contraseña antes de mirar la cuenta o el código (sin oráculo ni consumo).
  const canonicalNewPassword = prepareNewPasswordNfc(parsed.data.newPassword);
  await rejectIfBreachedNewPassword(canonicalNewPassword, log, deps);

  const normalizedCode = normalizeRecoveryCode(parsed.data.recoveryCode);
  const codeFormatOk = isValidNormalizedRecoveryCode(normalizedCode);

  const user = await db.user.findUnique({ where: { email: parsed.data.email } });
  const accountOk = user !== null && accountAcceptsSession(user);
  const unusedRows =
    accountOk && codeFormatOk
      ? await db.recoveryCode.findMany({
          where: { userId: user.id, usedAt: null },
          select: { id: true, codeHash: true },
          take: RECOVERY_CODE_COUNT,
        })
      : [];

  // Trabajo Argon2id constante (siempre RECOVERY_CODE_COUNT verificaciones, sin cortocircuito).
  let matchedRowId: string | null = null;
  for (const row of unusedRows) {
    const ok = await verifyPassword(row.codeHash, normalizedCode);
    if (ok && matchedRowId === null) matchedRowId = row.id;
  }
  for (let i = unusedRows.length; i < RECOVERY_CODE_COUNT; i++) {
    await verifyPassword(DUMMY_PASSWORD_HASH, "timing-check");
  }

  if (!accountOk || !user || !matchedRowId) {
    await db.auditLog.create({
      data: {
        userId: user?.id ?? null,
        action: "auth.recovery.failure",
        entityType: "User",
        entityId: user?.id ?? null,
        ip: ctx.ip,
        metadata: { reason: "invalid_recovery" },
      },
    });
    log.warn("auth.recovery.rejected", { reason: "invalid_recovery" });
    throw new UnauthenticatedError(INVALID_RECOVERY);
  }

  const newPasswordHash = await hashPassword(canonicalNewPassword);

  try {
    const revokedSessions = await db.$transaction(async (tx) => {
      const locked = await lockAccountRow(tx, user.id);
      if (!accountAcceptsSession(locked)) throw new UnauthenticatedError(INVALID_RECOVERY);

      const consumed = await tx.recoveryCode.updateMany({
        where: { id: matchedRowId, userId: user.id, usedAt: null },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) throw new UnauthenticatedError(INVALID_RECOVERY);

      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: newPasswordHash, passwordNormalization: "nfc" },
      });
      const deleted = await tx.session.deleteMany({ where: { userId: user.id } });
      await decrementRateLimit(tx, ipKey, now);
      await decrementRateLimit(tx, identityKey, now);
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "auth.recovery.success",
          entityType: "User",
          entityId: user.id,
          ip: ctx.ip,
          metadata: { recoveryCodeId: matchedRowId, revokedSessions: deleted.count },
        },
      });
      return deleted.count;
    });

    log.info("auth.recovery.success", { userId: user.id, revokedSessions });
    return { userId: user.id, revokedSessions };
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      await db.auditLog.create({
        data: {
          userId: user.id,
          action: "auth.recovery.failure",
          entityType: "User",
          entityId: user.id,
          ip: ctx.ip,
          metadata: { reason: "invalid_recovery" },
        },
      });
      log.warn("auth.recovery.rejected", { reason: "invalid_recovery" });
      throw err;
    }
    throw err;
  }
}

export interface CliResetPasswordResult {
  userId: string;
  email: string;
  revokedSessions: number;
}

/**
 * Restablecimiento local por consola (`scripts/reset-password.ts`).
 * Aplica política `nfc` + comprobación de filtraciones, actualiza el hash, invalida
 * todas las sesiones activas y registra `auth.password.reset_cli` en `AuditLog`.
 */
export async function resetPasswordViaCli(
  db: PrismaClient,
  input: unknown,
  ctx: { log?: Logger } = {},
  deps: RecoveryDeps = {},
): Promise<CliResetPasswordResult> {
  const parsed = cliResetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos no válidos");
  }
  const log = ctx.log ?? defaultLogger;
  const canonicalNewPassword = prepareNewPasswordNfc(parsed.data.newPassword);
  await rejectIfBreachedNewPassword(canonicalNewPassword, log, deps);

  const existing = await db.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, email: true, status: true, deletedAt: true },
  });
  if (!existing || !accountAcceptsSession(existing)) {
    throw new NotFoundError("No existe una cuenta activa con ese correo");
  }

  const newPasswordHash = await hashPassword(canonicalNewPassword);
  const revokedSessions = await db.$transaction(async (tx) => {
    const locked = await lockAccountRow(tx, existing.id);
    if (!accountAcceptsSession(locked)) {
      throw new NotFoundError("No existe una cuenta activa con ese correo");
    }
    await tx.user.update({
      where: { id: existing.id },
      data: { passwordHash: newPasswordHash, passwordNormalization: "nfc" },
    });
    const deleted = await tx.session.deleteMany({ where: { userId: existing.id } });
    await tx.auditLog.create({
      data: {
        userId: existing.id,
        action: "auth.password.reset_cli",
        entityType: "User",
        entityId: existing.id,
        ip: null,
        metadata: { source: "cli", revokedSessions: deleted.count },
      },
    });
    return deleted.count;
  });

  log.info("auth.password.reset_cli", { userId: existing.id, revokedSessions });
  return { userId: existing.id, email: existing.email, revokedSessions };
}
