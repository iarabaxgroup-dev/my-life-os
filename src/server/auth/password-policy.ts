// D-033. Una sola representación por cuenta: raw (UTF-8 exacto) o nfc.
// No hay trim, ni casefold, ni NFKC, ni un segundo intento con la otra política.
import { ValidationError } from "@/core/errors";
import { hasNoControlChars } from "@/core/validation/text";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "./password";

export const PASSWORD_MIN = 12;
/** Longitud de la representación canónica que sí se hashea (Argon2). */
export const PASSWORD_MAX = 128;
/**
 * Tope de la cadena tal como llega, antes de aplicar la política.
 * Evita normalizar o hashear cuerpos enormes. El 12–128 se mira después, sobre la forma canónica.
 */
export const PASSWORD_INPUT_MAX = 2048;

export const PASSWORD_POLICIES = ["raw", "nfc"] as const;
export type PasswordPolicy = (typeof PASSWORD_POLICIES)[number];

/** Material fijo del verify de relleno. No es una contraseña de usuario. */
const DUMMY_VERIFY_INPUT = "timing-check";

export type PasswordVerifier = (passwordHash: string, password: string) => Promise<boolean>;

export function parsePasswordPolicy(value: unknown): PasswordPolicy | null {
  return value === "raw" || value === "nfc" ? value : null;
}

/** Una política. Cualquier otro valor no se interpreta como raw ni como nfc. */
export function canonicalPassword(presented: string, policy: PasswordPolicy): string {
  if (policy === "raw") return presented;
  return presented.normalize("NFC");
}

export function canonicalAcceptable(canonical: string): boolean {
  return (
    canonical.length >= PASSWORD_MIN &&
    canonical.length <= PASSWORD_MAX &&
    hasNoControlChars(canonical)
  );
}

function passwordProblem(canonical: string): string {
  if (canonical.length < PASSWORD_MIN) {
    return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres`;
  }
  if (canonical.length > PASSWORD_MAX) {
    return `La contraseña no puede superar ${PASSWORD_MAX} caracteres`;
  }
  return "La contraseña contiene caracteres no permitidos";
}

/**
 * Representación y, después, validación. Devuelve solo la forma canónica.
 * No sirve para probar la otra política si esta falla.
 */
export function preparePassword(presented: string, policy: PasswordPolicy): string {
  const canonical = canonicalPassword(presented, policy);
  if (!canonicalAcceptable(canonical)) {
    throw new ValidationError("Datos no válidos", {
      details: [{ path: ["password"], code: "custom", message: passwordProblem(canonical) }],
    });
  }
  return canonical;
}

/**
 * Ilegal para raw y para nfc a la vez (longitud o controles). No verifica ningún hash:
 * solo permite un 400 que no depende de la cuenta. No es un fallback de login.
 */
export function rejectedByAllPolicies(presented: string): boolean {
  return PASSWORD_POLICIES.every(
    (policy) => !canonicalAcceptable(canonicalPassword(presented, policy)),
  );
}

/** Mensaje fijo, sin la contraseña. Usa la forma raw solo para elegir el texto. */
export function passwordRejectionMessage(presented: string): string {
  return passwordProblem(canonicalPassword(presented, "raw"));
}

/**
 * Comprueba el hash con UNA política. Si la marca falta o no es raw/nfc, un solo
 * verify de relleno y false: no se prueban las dos formas.
 */
export async function checkStoredPassword(
  storedHash: string,
  presented: string,
  policy: unknown,
  verify: PasswordVerifier = verifyPassword,
): Promise<boolean> {
  const parsed = parsePasswordPolicy(policy);
  if (!parsed) {
    const material =
      presented.length <= PASSWORD_MAX && hasNoControlChars(presented)
        ? presented
        : DUMMY_VERIFY_INPUT;
    await verify(DUMMY_PASSWORD_HASH, material);
    return false;
  }
  const canonical = canonicalPassword(presented, parsed);
  if (!canonicalAcceptable(canonical)) {
    await verify(DUMMY_PASSWORD_HASH, DUMMY_VERIFY_INPUT);
    return false;
  }
  return verify(storedHash, canonical);
}
