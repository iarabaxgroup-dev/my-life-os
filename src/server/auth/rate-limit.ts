// Solo servidor. Contadores de login y registro en la tabla RateLimit (D-033).
import { Prisma, type PrismaClient } from "@prisma/client";
import { RateLimitError } from "@/core/errors";

/** Ventana fija de los contadores de autenticación. */
export const RATE_WINDOW_MS = 15 * 60 * 1000;
/** Fallos de login antes del 429. El intento número 6 ya no comprueba la contraseña. */
export const LOGIN_MAX_FAILURES = 5;
/** Peticiones de registro por IP y ventana. El Argon2 ya no corre si el registro está cerrado. */
export const REGISTER_MAX_ATTEMPTS = 30;

export function windowStart(now: Date, windowMs = RATE_WINDOW_MS): Date {
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}

export function retryAfterSeconds(now: Date, windowMs = RATE_WINDOW_MS): number {
  const start = windowStart(now, windowMs).getTime();
  return Math.max(1, Math.ceil((start + windowMs - now.getTime()) / 1000));
}

export function loginEmailKey(email: string): string {
  return `login:email:${email}`;
}

export function loginIpKey(ip: string): string {
  return `login:ip:${ip}`;
}

export function registerIpKey(ip: string | null): string {
  return `register:ip:${ip ?? "none"}`;
}

async function countAt(db: PrismaClient, key: string, start: Date): Promise<number> {
  const row = await db.rateLimit.findUnique({
    where: { key_windowStart: { key, windowStart: start } },
    select: { count: true },
  });
  return row?.count ?? 0;
}

async function increment(db: PrismaClient, key: string, start: Date): Promise<void> {
  await db.$queryRaw(
    Prisma.sql`
      INSERT INTO "RateLimit" ("key", "windowStart", "count", "createdAt", "updatedAt")
      VALUES (${key}, ${start}, 1, NOW(), NOW())
      ON CONFLICT ("key", "windowStart")
      DO UPDATE SET "count" = "RateLimit"."count" + 1, "updatedAt" = NOW()
    `,
  );
}

/** 429 si esta clave ya acumuló `max` en la ventana actual. No incrementa. */
export async function assertUnderLimit(
  db: PrismaClient,
  keys: readonly string[],
  max: number,
  now = new Date(),
): Promise<void> {
  const start = windowStart(now);
  for (const key of keys) {
    if ((await countAt(db, key, start)) >= max) {
      throw new RateLimitError(retryAfterSeconds(now));
    }
  }
}

export async function recordFailures(
  db: PrismaClient,
  keys: readonly string[],
  now = new Date(),
): Promise<void> {
  const start = windowStart(now);
  for (const key of keys) await increment(db, key, start);
}

export async function clearLimits(db: PrismaClient, keys: readonly string[]): Promise<void> {
  if (keys.length === 0) return;
  await db.rateLimit.deleteMany({ where: { key: { in: [...keys] } } });
}

/** Cuenta la petición de registro y bloquea a partir del tope (D-031, D-033). */
export async function consumeRegisterAttempt(
  db: PrismaClient,
  ip: string | null,
  now = new Date(),
): Promise<void> {
  const key = registerIpKey(ip);
  await assertUnderLimit(db, [key], REGISTER_MAX_ATTEMPTS, now);
  await recordFailures(db, [key], now);
}
