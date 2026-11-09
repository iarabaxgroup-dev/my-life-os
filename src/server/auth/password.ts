// Solo servidor. Hash de contraseñas con Argon2id (D-003, ARCHITECTURE §6).
import { hash, verify } from "@node-rs/argon2";

/**
 * Parámetros OWASP para Argon2id: m=19 MiB, t=2, p=1 (ARCHITECTURE §6).
 * `algorithm: 2` es `Algorithm.Argon2id`; se usa el literal porque el enum es `const enum`
 * y no se puede importar con `isolatedModules`.
 */
export const ARGON2_OPTIONS = {
  algorithm: 2,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

/**
 * Hash Argon2id ya calculado (m=19456, t=2, p=1) para igualar el tiempo cuando el
 * correo no existe. No es la contraseña de nadie y no hay que sustituirlo por uno
 * con menos memoria o menos pasadas. El texto de origen no está en el repositorio.
 */
export const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$wv4SvoXDxbUgYk9C1MGBBA$FqghgSt9FqdV/Y6G8ypsPdd4JQ418lMfPC5tg2AaVGU";

/** Lo usará el login (F1-04). Nunca lanza por un hash mal formado: devuelve false. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
