import { z } from "zod";
import { ValidationError } from "@/core/errors";
import { isCleanDisplayText } from "@/core/validation/text";
import { MAX_DESKTOPS } from "@/server/preferences/preferences";
import { desktopBackgroundSchema } from "./background";

export const DESKTOP_NAME_MAX = 60;
export const DESKTOP_ICON_MAX = 32;

export const DEFAULT_DESKTOPS = [
  { name: "General", icon: "layout-grid", isDefault: true },
  { name: "Organización", icon: "calendar", isDefault: false },
  { name: "Personal", icon: "user", isDefault: false },
] as const;

export const desktopIdSchema = z.uuid({ error: "Identificador de escritorio no válido" });

const desktopNameSchema = z
  .string({ error: "El nombre del escritorio es obligatorio" })
  .trim()
  .min(1, "El nombre del escritorio es obligatorio")
  .max(DESKTOP_NAME_MAX, `El nombre no puede superar ${DESKTOP_NAME_MAX} caracteres`)
  .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos");

const desktopIconSchema = z
  .string()
  .trim()
  .min(1, "El icono no puede estar vacío")
  .max(DESKTOP_ICON_MAX, `El icono no puede superar ${DESKTOP_ICON_MAX} caracteres`)
  .regex(/^[a-z0-9-]+$/, "El icono solo admite letras minúsculas, números y guiones");

export const createDesktopSchema = z.strictObject({
  name: desktopNameSchema,
  icon: desktopIconSchema.nullable().optional(),
  isDefault: z.boolean().optional(),
  background: desktopBackgroundSchema.optional(),
  templateId: z.string().uuid().optional(),
});

export type CreateDesktopInput = z.infer<typeof createDesktopSchema>;

export const updateDesktopSchema = z
  .strictObject({
    name: desktopNameSchema.optional(),
    icon: desktopIconSchema.nullable().optional(),
    isDefault: z.boolean().optional(),
    background: desktopBackgroundSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "No hay ningún campo que actualizar",
  });

export type UpdateDesktopInput = z.infer<typeof updateDesktopSchema>;

export const reorderDesktopsSchema = z
  .strictObject({
    ids: z
      .array(desktopIdSchema, { error: "Se requiere una lista de identificadores" })
      .min(1, "La lista de escritorios no puede estar vacía")
      .max(MAX_DESKTOPS, `No se admiten más de ${MAX_DESKTOPS} escritorios`),
  })
  .refine((v) => new Set(v.ids).size === v.ids.length, {
    path: ["ids"],
    message: "La lista contiene escritorios duplicados",
  });

export type ReorderDesktopsInput = z.infer<typeof reorderDesktopsSchema>;

export function parseDesktopId(rawId: unknown): string {
  const r = desktopIdSchema.safeParse(rawId);
  if (!r.success) throw ValidationError.fromZod(r.error.issues, "Identificador no válido");
  return r.data;
}

export function parseCreateDesktop(input: unknown): CreateDesktopInput {
  const r = createDesktopSchema.safeParse(input);
  if (!r.success) throw ValidationError.fromZod(r.error.issues, "Datos de escritorio no válidos");
  return r.data;
}

export function parseUpdateDesktop(input: unknown): UpdateDesktopInput {
  const r = updateDesktopSchema.safeParse(input);
  if (!r.success) throw ValidationError.fromZod(r.error.issues, "Datos de escritorio no válidos");
  return r.data;
}

export function parseReorderDesktops(input: unknown): ReorderDesktopsInput {
  const r = reorderDesktopsSchema.safeParse(input);
  if (!r.success) throw ValidationError.fromZod(r.error.issues, "Orden de escritorios no válido");
  return r.data;
}

export function buildDuplicateName(original: string): string {
  const suffix = " (copia)";
  const trimmed = original.trim();
  const maxBase = DESKTOP_NAME_MAX - suffix.length;
  const base = trimmed.length > maxBase ? trimmed.slice(0, maxBase).trimEnd() : trimmed;
  return `${base}${suffix}`;
}
