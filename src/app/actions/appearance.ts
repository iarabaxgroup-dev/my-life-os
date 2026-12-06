"use server";

import { cookies, headers } from "next/headers";
import { UnauthenticatedError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { actionSession } from "@/server/auth/action-session";
import { prisma } from "@/server/db";
import { assertActionMutation } from "@/server/http/same-origin";
import { saveAppearance, validateAppearance } from "@/server/preferences/appearance";
import { writeAppearanceCookies } from "@/server/preferences/appearance-cookies";
import { updatePreferences, type Preferences } from "@/server/preferences/preferences";
import { APPEARANCE_STYLE_COOKIE, parseAppearanceStyle, type Appearance } from "@/ui/appearance";

/**
 * Guarda la apariencia. Con sesión vigente, primero en `UserPreference` (F1-12) con el
 * `userId` de la sesión; si la BD falla, no toca las cookies. Sin sesión (catálogo
 * público `/dev/ui`), solo cookies, como en F1-10. Las cookies son caché para pintar
 * en servidor sin parpadeo. Valores no válidos → ValidationError (400).
 */
export async function setAppearance(input: unknown): Promise<Appearance> {
  // Antes de las cookies y de la BD. No usa el id de la acción: Origin y Host de APP_URL.
  assertActionMutation(await headers(), getEnv().APP_URL);
  const a = validateAppearance(input);
  const jar = await cookies();
  const session = await actionSession();
  const saved: Appearance = session
    ? await saveAppearance(prisma, { userId: session.userId }, a)
    : {
        theme: a.theme,
        accent: a.accent,
        appearanceStyle:
          a.appearanceStyle ?? parseAppearanceStyle(jar.get(APPEARANCE_STYLE_COOKIE)?.value),
      };
  writeAppearanceCookies(jar, saved);
  return saved;
}

/**
 * Guarda preferencias de la cuenta (F1-12). Exige sesión: sin ella, 401 y nada cambia.
 * Mismo servicio y mismas reglas que `PATCH /api/v1/preferences`.
 */
export async function savePreferences(input: unknown): Promise<Preferences> {
  assertActionMutation(await headers(), getEnv().APP_URL);
  const session = await actionSession();
  if (!session) throw new UnauthenticatedError();
  const prefs = await updatePreferences(prisma, { userId: session.userId }, input);
  writeAppearanceCookies(await cookies(), prefs);
  return prefs;
}
