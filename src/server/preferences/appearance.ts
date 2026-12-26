// Solo servidor: no importar desde componentes cliente (no usamos el paquete
// `server-only` para no añadir dependencias; este módulo recibe un PrismaClient).
import type { PrismaClient } from "@prisma/client";
import { ValidationError } from "@/core/errors";
import { appearanceSchema, type Appearance, type AppearanceInput } from "@/ui/appearance";
import { loadPreferences, updatePreferences } from "./preferences";

/**
 * Valida tema, acento y estilo (opcional) contra las listas cerradas del design system.
 * @throws {ValidationError} (HTTP 400 vía `toHttpError`) si algún valor no es válido.
 */
export function validateAppearance(input: unknown): AppearanceInput {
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

function pickAppearance(p: Appearance): Appearance {
  return { theme: p.theme, accent: p.accent, appearanceStyle: p.appearanceStyle };
}

/** Persiste tema, CLAVE del acento y, si viene, el estilo en `UserPreference` (F1-12). */
export async function saveAppearance(
  db: PrismaClient,
  ctx: AppearanceContext,
  input: unknown,
): Promise<Appearance> {
  const a = validateAppearance(input);
  const patch = a.appearanceStyle === undefined ? { theme: a.theme, accent: a.accent } : a;
  return pickAppearance(await updatePreferences(db, ctx, patch));
}

/** Lee la apariencia guardada; valores desconocidos caen a los por defecto. */
export async function loadAppearance(
  db: PrismaClient,
  ctx: AppearanceContext,
): Promise<Appearance> {
  return pickAppearance(await loadPreferences(db, ctx));
}
