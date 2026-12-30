import { z } from "zod";

const booleanFromString = z
  .enum(["true", "false", "1", "0"])
  .default("false")
  .transform((v) => v === "true" || v === "1");

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z
      .string({ error: "es obligatoria" })
      .min(1, "es obligatoria")
      .refine((v) => /^postgres(ql)?:\/\//.test(v), "debe empezar por postgresql://"),
    APP_URL: z
      .string({ error: "es obligatoria" })
      .url("debe ser una URL válida")
      .refine((v) => /^https?:\/\//.test(v), "debe usar http o https"),
    LAN_ACCESS: booleanFromString,
    TRUSTED_PROXY: z.union([z.ipv4(), z.ipv6()]).optional(),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    DATA_DIR: z.string().min(1).default("./data"),
    MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(10 * 1024 * 1024)
      .default(10 * 1024 * 1024),
    // Solo el prefijo k-anónimo. En producción, el host oficial; en dev/test, un doble en loopback.
    PWNED_RANGE_URL: z.string().url().default("https://api.pwnedpasswords.com/range"),
    BACKUP_AGE_PUBLIC_KEY: z
      .string()
      .regex(/^age1[0-9a-z]+$/, "debe ser una clave pública age (age1...)")
      .optional(),
  })
  .superRefine((env, ctx) => {
    // D-015: el acceso LAN exige HTTPS para que la cookie de sesión sea Secure.
    if (env.LAN_ACCESS && !env.APP_URL.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        path: ["APP_URL"],
        message: "debe usar https:// cuando LAN_ACCESS=true",
      });
    }
    if (!isAllowedPwnedRangeUrl(env.PWNED_RANGE_URL, env.NODE_ENV)) {
      ctx.addIssue({
        code: "custom",
        path: ["PWNED_RANGE_URL"],
        message: "solo admite el servicio de prefijos oficial o un doble en loopback (dev/test)",
      });
    }
  });

/** El prefijo del hash no puede ir a un host arbitrario. El valor no entra en el mensaje. */
export function isAllowedPwnedRangeUrl(raw: string, nodeEnv: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") {
    return false;
  }
  const path = url.pathname.replace(/\/$/, "") || "/";
  const official =
    url.protocol === "https:" &&
    url.hostname === "api.pwnedpasswords.com" &&
    url.port === "" &&
    path === "/range";
  if (official) return true;
  const loopback =
    (nodeEnv === "development" || nodeEnv === "test") &&
    url.protocol === "http:" &&
    (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  return loopback;
}

export type Env = z.infer<typeof envSchema>;
