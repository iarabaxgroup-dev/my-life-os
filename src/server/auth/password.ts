// Solo servidor. Hash de contraseñas con Argon2id (D-003, ARCHITECTURE §6).
import { randomBytes } from "node:crypto";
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
 * Hash de relleno para un correo que no existe. Así el login no responde antes
 * que cuando el usuario sí está. No corresponde a ninguna cuenta.
 * 32 bytes aleatorios: no es una contraseña que alguien pueda presentar.
 */
let dummyHash: Promise<string> | undefined;
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomDummy());
  return dummyHash;
}

function randomDummy(): string {
  return randomBytes(32).toString("base64url");
}

/** Lo usará el login (F1-04). Nunca lanza por un hash mal formado: devuelve false. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
