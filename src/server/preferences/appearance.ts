import type { PrismaClient } from "@prisma/client";
import { parseAppearance, type Appearance } from "@/ui/appearance";
import { ACCENTS, accentFromHex, isAccent, isTheme } from "@/ui/tokens";

export class InvalidAppearanceError extends Error {}

/** Valida tema y acento contra las listas cerradas del design system. */
export function validateAppearance(input: { theme: unknown; accent: unknown }): Appearance {
  if (!isTheme(input.theme) || !isAccent(input.accent)) {
    throw new InvalidAppearanceError("Tema o acento no válido");
  }
  return { theme: input.theme, accent: input.accent };
}

/** Persiste el tema y el acento del usuario (F1-10). Lo llamará la acción cuando exista sesión (F1-04). */
export async function saveAppearance(
  db: PrismaClient,
  userId: string,
  input: { theme: unknown; accent: unknown },
): Promise<Appearance> {
  const a = validateAppearance(input);
  const data = { theme: a.theme, accentColor: ACCENTS[a.accent].hex };
  await db.userPreference.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return a;
}

export async function loadAppearance(db: PrismaClient, userId: string): Promise<Appearance> {
  const p = await db.userPreference.findUnique({ where: { userId } });
  return p
    ? { theme: p.theme, accent: accentFromHex(p.accentColor) }
    : parseAppearance(undefined, undefined);
}
