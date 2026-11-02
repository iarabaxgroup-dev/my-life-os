"use server";

import { cookies } from "next/headers";
import { validateAppearance } from "@/server/preferences/appearance";
import { ACCENT_COOKIE, THEME_COOKIE, type Appearance } from "@/ui/appearance";

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Guarda la apariencia en cookies para pintarla en servidor sin parpadeo.
 * TODO(F1-04): con sesión, llamar también a saveAppearance(prisma, session.userId, …)
 * y, al iniciar sesión, copiar la preferencia de BD a las cookies.
 */
export async function setAppearance(input: {
  theme: unknown;
  accent: unknown;
}): Promise<Appearance> {
  const a = validateAppearance(input);
  const jar = await cookies();
  const opts = { path: "/", maxAge: ONE_YEAR, sameSite: "lax" as const, httpOnly: true };
  jar.set(THEME_COOKIE, a.theme, opts);
  jar.set(ACCENT_COOKIE, a.accent, opts);
  return a;
}
