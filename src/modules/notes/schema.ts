import { z } from "zod";
import { isCleanDisplayText } from "@/core/validation/text";

/** Permite saltos de línea y tabulaciones en el cuerpo de una nota, bloqueando caracteres de control peligrosos. */
function isCleanNoteContent(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue;
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

export const noteTitleSchema = z
  .string()
  .trim()
  .max(120, "El título no puede superar 120 caracteres")
  .refine(isCleanDisplayText, "El título contiene caracteres no permitidos");

export const noteContentSchema = z
  .string()
  .max(10_000, "El contenido no puede superar 10.000 caracteres")
  .refine(isCleanNoteContent, "El contenido contiene caracteres no permitidos");

export const createNoteSchema = z
  .strictObject({
    title: noteTitleSchema.default(""),
    content: noteContentSchema.default(""),
    pinned: z.boolean().default(false),
  })
  .refine((v) => v.title.trim().length > 0 || v.content.trim().length > 0, {
    message: "Escribe un título o contenido para guardar la nota",
    path: ["content"],
  });

export const updateNoteSchema = z
  .strictObject({
    title: noteTitleSchema.optional(),
    content: noteContentSchema.optional(),
    pinned: z.boolean().optional(),
  })
  .refine((v) => v.title !== undefined || v.content !== undefined || v.pinned !== undefined, {
    message: "Debes indicar al menos un campo a actualizar",
  });

export const noteIdParamSchema = z.string().uuid("Identificador de nota no válido");
