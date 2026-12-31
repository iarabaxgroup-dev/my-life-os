import { z } from "zod";
import { isCleanDisplayText } from "@/core/validation/text";
import { GOAL_LINK_ENTITY_TYPES, GOAL_PROGRESS_MODES, GOAL_STATUSES } from "./schema-types";

const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(ymd: string): boolean {
  if (!DATE_YMD_RE.test(ymd)) return false;
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
}

const optionalDateSchema = z
  .union([
    z.null(),
    z
      .string()
      .trim()
      .refine(isValidCalendarDate, "La fecha objetivo debe tener formato válido YYYY-MM-DD"),
  ])
  .optional();

const optionalCategoryIdSchema = z
  .union([z.null(), z.string().uuid("Identificador de categoría no válido")])
  .optional();

export const goalIdParamSchema = z.string().uuid("Identificador de objetivo no válido");
export const goalLinkIdParamSchema = z.string().uuid("Identificador de enlace no válido");

export const createGoalSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1, "El título del objetivo es obligatorio")
    .max(160, "Máximo 160 caracteres")
    .refine(isCleanDisplayText, "El título contiene caracteres no permitidos"),
  description: z
    .string()
    .trim()
    .max(1000, "Máximo 1000 caracteres")
    .refine(
      (v) => v === "" || isCleanDisplayText(v),
      "La descripción contiene caracteres no permitidos",
    )
    .optional(),
  targetDate: optionalDateSchema,
  status: z.enum(GOAL_STATUSES).optional(),
  progressMode: z.enum(GOAL_PROGRESS_MODES).optional(),
  manualProgress: z.number().int().min(0).max(100).optional(),
  categoryId: optionalCategoryIdSchema,
});

export const updateGoalSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1, "El título del objetivo es obligatorio")
      .max(160, "Máximo 160 caracteres")
      .refine(isCleanDisplayText, "El título contiene caracteres no permitidos")
      .optional(),
    description: z
      .string()
      .trim()
      .max(1000, "Máximo 1000 caracteres")
      .refine(
        (v) => v === "" || isCleanDisplayText(v),
        "La descripción contiene caracteres no permitidos",
      )
      .optional(),
    targetDate: optionalDateSchema,
    status: z.enum(GOAL_STATUSES).optional(),
    progressMode: z.enum(GOAL_PROGRESS_MODES).optional(),
    manualProgress: z.number().int().min(0).max(100).optional(),
    categoryId: optionalCategoryIdSchema,
  })
  .refine((v) => Object.keys(v).length > 0, "Debe indicarse al menos un campo a actualizar");

export const createGoalLinkSchema = z.strictObject({
  entityType: z.enum(GOAL_LINK_ENTITY_TYPES),
  entityId: z.string().uuid("Identificador de entidad no válido"),
});

export const listGoalsQuerySchema = z.strictObject({
  status: z.enum(GOAL_STATUSES).optional(),
  categoryId: z.string().uuid("Identificador de categoría no válido").optional(),
});

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export type CreateGoalLinkInput = z.infer<typeof createGoalLinkSchema>;
export type ListGoalsQuery = z.infer<typeof listGoalsQuerySchema>;
