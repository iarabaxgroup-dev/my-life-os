// Rate limit atómico en la tabla RateLimit (F1-04).
// Cifras que sí están escritas: 5 fallos y un bloqueo temporal. La ventana de 15 minutos
// es la concreción de «temporal» (API_SPEC). No hay castigo exponencial: la arquitectura
// dice «bloqueo progresivo» sin más cifras, y aquí el contador avanza hasta el tope.
import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

export const AUTH_ATTEMPT_LIMIT = 5;
export const FILE_UPLOAD_LIMIT = 30;
export const AUTH_WINDOW_MS = 15 * 60 * 1000;

type RateDb = Pick<PrismaClient, "$queryRaw" | "$executeRaw">;

export function rateWindowStart(now: Date): Date {
  const t = now.getTime();
  return new Date(t - (t % AUTH_WINDOW_MS));
}

/** Segundos hasta el final de la ventana actual (mínimo 1, para `Retry-After`). */
export function retryAfterSeconds(now: Date): number {
  const end = rateWindowStart(now).getTime() + AUTH_WINDOW_MS;
  return Math.max(1, Math.ceil((end - now.getTime()) / 1000));
}

function asCount(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  throw new Error("rate_limit_count_missing");
}

/**
 * Suma 1 en una sola sentencia. Dos peticiones a la vez no pueden leer el mismo
 * valor y perder un incremento: `INSERT … ON CONFLICT DO UPDATE` es atómico.
 */
export async function incrementRateLimit(db: RateDb, key: string, now: Date): Promise<number> {
  const windowStart = rateWindowStart(now);
  // Ventanas ya cerradas no cuentan: se borran para no acumular una clave por intento viejo.
  await db.$executeRaw`DELETE FROM "RateLimit" WHERE "windowStart" < ${windowStart}`;
  const rows = await db.$queryRaw<Array<{ count: number | bigint }>>`
    INSERT INTO "RateLimit" ("key", "windowStart", "count", "createdAt", "updatedAt")
    VALUES (${key}, ${windowStart}, 1, NOW(), NOW())
    ON CONFLICT ("key", "windowStart")
    DO UPDATE SET "count" = "RateLimit"."count" + 1, "updatedAt" = NOW()
    RETURNING "count"
  `;
  return asCount(rows[0]?.count);
}

/** Deshace un incremento (un login correcto no cuenta como fallo). Nunca baja de 0. */
export async function decrementRateLimit(db: RateDb, key: string, now: Date): Promise<void> {
  const windowStart = rateWindowStart(now);
  await db.$executeRaw`
    UPDATE "RateLimit"
    SET "count" = GREATEST("count" - 1, 0), "updatedAt" = NOW()
    WHERE "key" = ${key} AND "windowStart" = ${windowStart}
  `;
}

export const loginIpKey = (ip: string) => `login:ip:${ip}`;
/**
 * Identidad de login (CR-48-1). El correo ya normalizado (trim + minúsculas, el mismo
 * criterio que el schema) se guarda solo como SHA-256: la tabla no contiene el correo,
 * exista o no la fila de usuario.
 */
export function loginIdentityKey(normalizedEmail: string): string {
  const digest = createHash("sha256").update(normalizedEmail, "utf8").digest("hex");
  return `login:id:${digest}`;
}
export const registerIpKey = (ip: string) => `register:ip:${ip}`;
export function registerIdentityKey(normalizedEmail: string): string {
  const digest = createHash("sha256").update(normalizedEmail, "utf8").digest("hex");
  return `register:id:${digest}`;
}
export const recoverIpKey = (ip: string) => `recover:ip:${ip}`;
export function recoverIdentityKey(normalizedEmail: string): string {
  const digest = createHash("sha256").update(normalizedEmail, "utf8").digest("hex");
  return `recover:id:${digest}`;
}
export const recoveryCodesIpKey = (ip: string) => `recovery-codes:ip:${ip}`;
export const recoveryCodesUserKey = (userId: string) => `recovery-codes:user:${userId}`;
export const passwordChangeIpKey = (ip: string) => `password-change:ip:${ip}`;
export const passwordChangeUserKey = (userId: string) => `password-change:user:${userId}`;

export const fileUploadIpKey = (ip: string) => `file-upload:ip:${ip}`;
export const fileUploadUserKey = (userId: string) => `file-upload:user:${userId}`;

export function overUploadLimit(count: number): boolean {
  return count > FILE_UPLOAD_LIMIT;
}

export function overLimit(count: number): boolean {
  return count > AUTH_ATTEMPT_LIMIT;
}
