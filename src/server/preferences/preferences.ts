// Solo servidor (F1-12). Recibe un PrismaClient; no importar desde componentes cliente.
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { ConflictError, ValidationError } from "@/core/errors";
import {
  accentSchema,
  appearanceStyleSchema,
  parseAppearance,
  themeSchema,
  type Appearance,
} from "@/ui/appearance";

/**
 * Idiomas aceptados. La interfaz solo existe en español: no se acepta otro idioma
 * hasta que haya traducciones. TODO(i18n): ampliar la lista cuando existan.
 */
export const LOCALES = ["es-ES"] as const;
export const DEFAULT_LOCALE = "es-ES";
export const DEFAULT_TIMEZONE = "Europe/Madrid";
export const MIN_DESKTOPS = 1;
export const MAX_DESKTOPS = 10;
export const DEFAULT_MAX_DESKTOPS = 3;

let zones: ReadonlySet<string> | undefined;
/** Zona IANA exacta (distingue mayúsculas) de la lista del runtime, más `UTC`. */
export function isIanaTimeZone(value: string): boolean {
  zones ??= new Set([...Intl.supportedValuesOf("timeZone"), "UTC"]);
  return zones.has(value);
}

const timezoneSchema = z
  .string()
  .max(64)
  .refine(isIanaTimeZone, { message: "Zona horaria no válida" });

/**
 * PATCH de preferencias. Todo opcional, pero al menos un campo. Claves extra
 * (`userId`, `spaceId`, `startDesktopId`...) → 400: el usuario sale de la sesión.
 */
export const preferencesPatchSchema = z
  .object({
    theme: themeSchema,
    accent: accentSchema,
    appearanceStyle: appearanceStyleSchema,
    locale: z.enum(LOCALES),
    timezone: timezoneSchema,
    maxDesktops: z.number().int().min(MIN_DESKTOPS).max(MAX_DESKTOPS),
    reducedMotion: z.boolean(),
    reducedTransparency: z.boolean(),
  })
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0, { message: "No hay nada que actualizar" });
export type PreferencesPatch = z.infer<typeof preferencesPatchSchema>;

export interface Preferences extends Appearance {
  locale: string;
  timezone: string;
  maxDesktops: number;
  reducedMotion: boolean;
  reducedTransparency: boolean;
}

/** `userId` DEBE salir de la sesión verificada en servidor, nunca del input. */
export interface PreferencesContext {
  userId: string;
}

type Db = PrismaClient | Prisma.TransactionClient;
/** Cuenta los escritorios del usuario. Se inyecta para poder probar el 409 de DSK-3. */
export type DesktopCounter = (db: Db, userId: string) => Promise<number>;

/**
 * F2-02: cuenta los escritorios activos del usuario dentro de la transacción,
 * serializada con el mismo advisory lock por usuario que `createDesktop` /
 * `duplicateDesktop` para impedir carreras al bajar `maxDesktops` (DSK-3).
 */
export const countDesktops: DesktopCounter = async (tx, userId) => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`desktops:${userId}`}))`;
  return tx.desktop.count({
    where: { userId, deletedAt: null, space: { deletedAt: null, members: { some: { userId } } } },
  });
};

export function validatePreferencesPatch(input: unknown): PreferencesPatch {
  const r = preferencesPatchSchema.safeParse(input);
  if (!r.success) throw ValidationError.fromZod(r.error.issues, "Preferencias no válidas");
  return r.data;
}

type Row = {
  theme: unknown;
  accentColor: unknown;
  appearanceStyle: unknown;
  locale: string;
  timezone: string;
  maxDesktops: number;
  reducedMotion: boolean;
  reducedTransparency: boolean;
} | null;

function toPreferences(row: Row): Preferences {
  return {
    ...parseAppearance(row?.theme, row?.accentColor, row?.appearanceStyle),
    locale:
      row && (LOCALES as readonly string[]).includes(row.locale) ? row.locale : DEFAULT_LOCALE,
    timezone: row && isIanaTimeZone(row.timezone) ? row.timezone : DEFAULT_TIMEZONE,
    maxDesktops: row?.maxDesktops ?? DEFAULT_MAX_DESKTOPS,
    reducedMotion: row?.reducedMotion ?? false,
    reducedTransparency: row?.reducedTransparency ?? false,
  };
}

/** Preferencias guardadas; sin fila, los valores por defecto (no crea la fila al leer). */
export async function loadPreferences(db: Db, ctx: PreferencesContext): Promise<Preferences> {
  return toPreferences(await db.userPreference.findUnique({ where: { userId: ctx.userId } }));
}

/**
 * Valida (400) y guarda solo los campos enviados. Bajar `maxDesktops` por debajo de
 * los escritorios que ya tiene el usuario → 409 (DSK-3: el límite vive en el servicio).
 */
export async function updatePreferences(
  db: PrismaClient,
  ctx: PreferencesContext,
  input: unknown,
  deps: { countDesktops: DesktopCounter } = { countDesktops },
): Promise<Preferences> {
  const patch = validatePreferencesPatch(input);
  return db.$transaction(async (tx) => {
    if (patch.maxDesktops !== undefined) {
      const existing = await deps.countDesktops(tx, ctx.userId);
      if (patch.maxDesktops < existing) {
        throw new ConflictError("Tienes más escritorios que ese límite. Borra alguno antes", {
          details: { desktops: existing },
        });
      }
    }
    const { accent, ...rest } = patch;
    const data = { ...rest, ...(accent !== undefined ? { accentColor: accent } : {}) };
    const row = await tx.userPreference.upsert({
      where: { userId: ctx.userId },
      create: { userId: ctx.userId, ...data },
      update: data,
    });
    return toPreferences(row);
  });
}
