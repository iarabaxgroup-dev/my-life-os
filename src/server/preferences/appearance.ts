// Solo servidor: no importar desde componentes cliente (no usamos el paquete
// `server-only` para no añadir dependencias; este módulo recibe un PrismaClient).
import type { PrismaClient } from "@prisma/client";
import { ValidationError } from "@/core/errors";
import { appearanceSchema, parseAppearance, type Appearance } from "@/ui/appearance";

/**
 * Valida tema y acento contra las listas cerradas del design system.
 * @throws {ValidationError} (HTTP 400 vía `toHttpError`) si algún valor no es válido.
 */
export function validateAppearance(input: unknown): Appearance {
  const r = appearanceSchema.safeParse(input);
  if (!r.success) throw ValidationError.fromZod(r.error.issues, "Tema o acento no válido");
  return r.data;
}

/**
 * Contexto de servidor del usuario autenticado. `userId` DEBE salir de la sesión
 * verificada en servidor, nunca del input del cliente.
 */
export interface AppearanceContext {
  userId: string;
}

/**
 * Persiste el tema y la CLAVE del acento en `UserPreference`.
 * TODO(F1-12): la acción `setAppearance` lo llamará con `{ userId: session.userId }`
 * obtenido de la sesión (F1-04); la cookie se mantiene como caché para pintar sin parpadeo.
 */
export async function saveAppearance(
  db: PrismaClient,
  ctx: AppearanceContext,
  input: unknown,
): Promise<Appearance> {
  const a = validateAppearance(input);
  const data = { theme: a.theme, accentColor: a.accent };
  await db.userPreference.upsert({
    where: { userId: ctx.userId },
    create: { userId: ctx.userId, ...data },
    update: data,
  });
  return a;
}

/** Lee la apariencia guardada; valores desconocidos caen a los por defecto. TODO(F1-12). */
export async function loadAppearance(
  db: PrismaClient,
  ctx: AppearanceContext,
): Promise<Appearance> {
  const p = await db.userPreference.findUnique({ where: { userId: ctx.userId } });
  return parseAppearance(p?.theme, p?.accentColor);
}
