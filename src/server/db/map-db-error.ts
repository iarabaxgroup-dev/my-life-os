// Solo servidor. Traduce errores de PostgreSQL que Prisma 6 deja en crudo (D-029).
import { ConflictError } from "@/core/errors";

const RESTRICT_MESSAGE =
  "No se puede borrar porque otros datos dependen de este registro. Transfiere la propiedad o elimínalos antes";

function readCode(value: unknown): string | null {
  if (typeof value !== "object" || value === null) return null;
  if (!("code" in value)) return null;
  const code = value.code;
  return typeof code === "string" ? code : null;
}

function readMetaCode(value: unknown): string | null {
  if (typeof value !== "object" || value === null || !("meta" in value)) return null;
  return readCode(value.meta);
}

/** `restrict_violation` de PostgreSQL, también cuando Prisma lo envuelve como P2010. */
export function isRestrictViolation(err: unknown): boolean {
  const code = readCode(err);
  if (code === "23001") return true;
  if (code === "P2010" && readMetaCode(err) === "23001") return true;
  if (err instanceof Error && /\b23001\b/.test(err.message)) return true;
  return false;
}

/** Vuelve a lanzar el error, o un 409 sin detalles internos si es un 23001. */
export function rethrowDbError(err: unknown): never {
  if (isRestrictViolation(err)) throw new ConflictError(RESTRICT_MESSAGE);
  throw err;
}
