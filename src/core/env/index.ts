import { envSchema, type Env } from "./schema";

export type { Env };

export class EnvValidationError extends Error {
  constructor(public readonly problems: string[]) {
    super(
      `Configuración inválida. Revisa tu .env (ver .env.example):\n${problems.map((p) => `  - ${p}`).join("\n")}`,
    );
    this.name = "EnvValidationError";
  }
}

/** Valida las variables de entorno. Nunca incluye los valores en el mensaje de error. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  // Las cadenas vacías cuentan como ausentes.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ""));
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues.map(
      (i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`,
    );
    throw new EnvValidationError(problems);
  }
  return result.data;
}

let cached: Env | undefined;

export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
