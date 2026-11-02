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
  });

export type Env = z.infer<typeof envSchema>;
