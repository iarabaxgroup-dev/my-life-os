"use server";

import { cookies, headers } from "next/headers";
import { getEnv } from "@/core/env";
import { assertActionMutation } from "@/server/http/same-origin";
import { validateAppearance } from "@/server/preferences/appearance";
import { ACCENT_COOKIE, THEME_COOKIE, type Appearance } from "@/ui/appearance";

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Guarda la apariencia en cookies para pintarla en servidor sin parpadeo.
 * Valores no válidos → ValidationError (400).
 * TODO(F1-12): guardar también en BD con saveAppearance(prisma, { userId: session.userId }, …)
 * (userId siempre de la sesión, nunca del input) y, al iniciar sesión, copiar la preferencia
 * de BD a las cookies. La cookie se queda como caché.
 * TODO(F1-12): el criterio «persiste en BD» de F1-10 se movió a F1-12. La sesión ya existe
 * (F1-04), pero esta acción sigue sin leerla y solo escribe cookies — ver docs/DEV_NOTES.md.
 */
export async function setAppearance(input: unknown): Promise<Appearance> {
  // Antes de las cookies. No usa el id de la acción: Origin y Host de APP_URL.
  assertActionMutation(await headers(), getEnv().APP_URL);
  const a = validateAppearance(input);
  const jar = await cookies();
  const opts = { path: "/", maxAge: ONE_YEAR, sameSite: "lax" as const, httpOnly: true };
  jar.set(THEME_COOKIE, a.theme, opts);
  jar.set(ACCENT_COOKIE, a.accent, opts);
  return a;
}
