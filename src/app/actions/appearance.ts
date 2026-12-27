"use server";

import { cookies, headers } from "next/headers";
import { ConflictError, UnauthenticatedError, ValidationError } from "@/core/errors";
import { getEnv } from "@/core/env";
import { actionSession } from "@/server/auth/action-session";
import { prisma } from "@/server/db";
import { assertActionMutation } from "@/server/http/same-origin";
import {
  saveAppearance,
  validateAppearance,
  type SavedAppearance,
} from "@/server/preferences/appearance";
import { writeAppearanceCookies } from "@/server/preferences/appearance-cookies";
import { updatePreferences, type Preferences } from "@/server/preferences/preferences";
import { APPEARANCE_STYLE_COOKIE, parseAppearanceStyle } from "@/ui/appearance";

/** Resultado de las acciones: no se lanzan los AppError esperados (CR59-1). */
export type AppearanceActionOk<T> = { ok: true; data: T };
export type AppearanceActionFail = {
  ok: false;
  code: "UNAUTHENTICATED" | "VALIDATION_ERROR" | "CONFLICT";
  details?: unknown;
};
export type AppearanceActionResult<T> = AppearanceActionOk<T> | AppearanceActionFail;

function actionFail(err: unknown): AppearanceActionFail {
  if (err instanceof UnauthenticatedError) return { ok: false, code: "UNAUTHENTICATED" };
  if (err instanceof ValidationError) {
    return { ok: false, code: "VALIDATION_ERROR", details: err.details };
  }
  if (err instanceof ConflictError) return { ok: false, code: "CONFLICT", details: err.details };
  throw err;
}

/**
 * Guarda la apariencia. Con sesión vigente, primero en `UserPreference` (F1-12) con el
 * `userId` de la sesión; si la BD falla, no toca las cookies. Sin sesión (catálogo
 * público `/dev/ui`), solo cookies, como en F1-10. Las cookies son caché para pintar
 * en servidor sin parpadeo. Valores no válidos → `{ ok: false, code: "VALIDATION_ERROR" }`.
 * El contrato HTTP 400/401 sigue en `GET`/`PATCH /api/v1/preferences`.
 */
export async function setAppearance(
  input: unknown,
): Promise<AppearanceActionResult<SavedAppearance>> {
  // Antes de las cookies y de la BD. No usa el id de la acción: Origin y Host de APP_URL.
  assertActionMutation(await headers(), getEnv().APP_URL);
  try {
    const a = validateAppearance(input);
    const jar = await cookies();
    const session = await actionSession();
    const saved: SavedAppearance = session
      ? await saveAppearance(prisma, { userId: session.userId }, a)
      : {
          theme: a.theme,
          accent: a.accent,
          appearanceStyle:
            a.appearanceStyle ?? parseAppearanceStyle(jar.get(APPEARANCE_STYLE_COOKIE)?.value),
          ...(a.reducedTransparency === undefined
            ? {}
            : { reducedTransparency: a.reducedTransparency }),
        };
    writeAppearanceCookies(jar, saved, getEnv().APP_URL);
    return { ok: true, data: saved };
  } catch (err) {
    return actionFail(err);
  }
}

/**
 * Guarda preferencias de la cuenta (F1-12). Exige sesión: sin ella,
 * `{ ok: false, code: "UNAUTHENTICATED" }` y nada cambia. Mismo servicio y
 * mismas reglas que `PATCH /api/v1/preferences`. Un conflicto de `maxDesktops`
 * (DSK-3) se devuelve como `{ ok: false, code: "CONFLICT" }`.
 */
export async function savePreferences(
  input: unknown,
): Promise<AppearanceActionResult<Preferences>> {
  assertActionMutation(await headers(), getEnv().APP_URL);
  try {
    const session = await actionSession();
    if (!session) return { ok: false, code: "UNAUTHENTICATED" };
    const prefs = await updatePreferences(prisma, { userId: session.userId }, input);
    writeAppearanceCookies(await cookies(), prefs, getEnv().APP_URL);
    return { ok: true, data: prefs };
  } catch (err) {
    return actionFail(err);
  }
}
