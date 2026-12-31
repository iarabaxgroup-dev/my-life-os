import { z } from "zod";
import { isCleanDisplayText } from "@/core/validation/text";
import { REMINDER_ENTITY_TYPES, REMINDER_STATUS_FILTERS } from "./schema-types";

export { REMINDER_ENTITY_TYPES, REMINDER_STATUS_FILTERS };
export type { ReminderDto, ReminderEntityType, ReminderStatusFilter } from "./schema-types";

// Regex planas sin grupos opcionales anidados (evita security/detect-unsafe-regex).
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_MINUTE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const ISO_UTC_SEC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const ISO_UTC_MS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ISO_OFFSET_SEC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;

function isValidReminderDateTime(value: string): boolean {
  const matches =
    DATE_ONLY_RE.test(value) ||
    LOCAL_MINUTE_RE.test(value) ||
    ISO_UTC_SEC_RE.test(value) ||
    ISO_UTC_MS_RE.test(value) ||
    ISO_OFFSET_SEC_RE.test(value);
  return matches && !Number.isNaN(Date.parse(value));
}

export const reminderIdParamSchema = z.string().uuid("Identificador de recordatorio no válido");

const nullableEntityIdSchema = z
  .union([z.null(), z.string().uuid("Identificador de entidad no válido")])
  .optional();

const remindAtSchema = z
  .string()
  .trim()
  .refine(
    isValidReminderDateTime,
    "Fecha de recordatorio no válida (usa formato ISO YYYY-MM-DDTHH:mm o UTC)",
  );

export const createReminderSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1, "El título del recordatorio es obligatorio")
      .max(160, "El título no puede superar 160 caracteres")
      .refine(isCleanDisplayText, "El título contiene caracteres no permitidos"),
    entityType: z
      .enum(REMINDER_ENTITY_TYPES, { error: "Tipo de entidad no válido" })
      .default("custom"),
    entityId: nullableEntityIdSchema,
    remindAt: remindAtSchema,
  })
  .superRefine((data, ctx) => {
    if (data.entityType === "custom" && data.entityId) {
      ctx.addIssue({
        code: "custom",
        path: ["entityId"],
        message: "Un recordatorio personalizado no puede tener entityId",
      });
    }
    if (data.entityType === "task" && !data.entityId) {
      ctx.addIssue({
        code: "custom",
        path: ["entityId"],
        message: "Un recordatorio de tarea requiere entityId",
      });
    }
  });

export const updateReminderSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1, "El título del recordatorio es obligatorio")
      .max(160, "El título no puede superar 160 caracteres")
      .refine(isCleanDisplayText, "El título contiene caracteres no permitidos")
      .optional(),
    entityType: z.enum(REMINDER_ENTITY_TYPES, { error: "Tipo de entidad no válido" }).optional(),
    entityId: nullableEntityIdSchema,
    remindAt: remindAtSchema.optional(),
  })
  .refine(
    (v) =>
      v.title !== undefined ||
      v.entityType !== undefined ||
      v.entityId !== undefined ||
      v.remindAt !== undefined,
    { message: "Debes indicar al menos un campo a actualizar" },
  );

export const listRemindersQuerySchema = z.strictObject({
  status: z.enum(REMINDER_STATUS_FILTERS).optional(),
  entityType: z.enum(REMINDER_ENTITY_TYPES).optional(),
  entityId: z.string().uuid("Identificador de entidad no válido").optional(),
});

export type CreateReminderInput = z.infer<typeof createReminderSchema>;
export type UpdateReminderInput = z.infer<typeof updateReminderSchema>;
export type ListRemindersQuery = z.infer<typeof listRemindersQuerySchema>;
