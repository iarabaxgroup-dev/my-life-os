// Comprobación de contraseñas filtradas sin enviar la contraseña (k-anonimato, estilo HIBP).
// Se manda solo el prefijo de 5 caracteres hexadecimales del SHA-1. El hash que se guarda
// sigue siendo Argon2id. El SHA-1 no se almacena y no sustituye a Argon2.
import { createHash } from "node:crypto";
import { getEnv } from "@/core/env";

export const HIBP_RANGE_URL = "https://api.pwnedpasswords.com/range";
const MAX_RANGE_BYTES = 1_000_000;

/** El servicio de prefijos no respondió. Quien llama debe rechazar la contraseña (fail closed). */
export class BreachCheckError extends Error {
  constructor() {
    super("breach_check_unavailable");
    this.name = "BreachCheckError";
  }
}

export function sha1Hex(password: string): string {
  return createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
}

/** `true` si el sufijo está en el cuerpo `SUFIJO:CUENTA` con cuenta > 0. */
export function rangeContainsSuffix(body: string, suffix: string): boolean {
  const target = suffix.toUpperCase();
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    const sep = trimmed.indexOf(":");
    if (sep <= 0) continue;
    const got = trimmed.slice(0, sep).trim().toUpperCase();
    const count = Number(trimmed.slice(sep + 1).trim());
    if (got === target && Number.isFinite(count) && count > 0) return true;
  }
  return false;
}

export interface BreachCheckOptions {
  fetchImpl?: typeof fetch;
  rangeUrl?: string;
  signal?: AbortSignal;
}

/**
 * `true` si la contraseña aparece en el corpus. Nunca pone la contraseña ni el hash
 * completo en la URL: solo `/<5 hex>`. No sigue redirecciones (el prefijo no sale del host).
 * Si la red falla, lanza `BreachCheckError` y no dice si estaba filtrada.
 */
export async function isPasswordBreached(
  password: string,
  options: BreachCheckOptions = {},
): Promise<boolean> {
  const rangeUrl = (options.rangeUrl ?? getEnv().PWNED_RANGE_URL).replace(/\/$/, "");
  const digest = sha1Hex(password);
  const prefix = digest.slice(0, 5);
  const suffix = digest.slice(5);
  const fetchImpl = options.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(`${rangeUrl}/${prefix}`, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      headers: {
        "Add-Padding": "true",
        Accept: "text/plain",
        "User-Agent": "my-life-os-password-check",
      },
      signal: options.signal ?? AbortSignal.timeout(3_000),
    });
  } catch {
    throw new BreachCheckError();
  }
  if (res.status < 200 || res.status >= 300) throw new BreachCheckError();
  const text = await res.text();
  if (text.length > MAX_RANGE_BYTES) throw new BreachCheckError();
  return rangeContainsSuffix(text, suffix);
}
