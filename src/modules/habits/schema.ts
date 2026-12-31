import { z } from "zod";
import { isCleanDisplayText } from "@/core/validation/text";
import { formatUtcDate } from "./streaks";

export { HABIT_FREQUENCY_KINDS } from "./schema-types";
export type {
  HabitDto,
  HabitFrequency,
  HabitFrequencyKind,
  HabitLogDto,
  HabitStatsDto,
} from "./schema-types";

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isValidDateString(v: string): boolean {
  if (!DATE_ONLY_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export const habitIdParamSchema = z.string().uuid("Identificador de hábito no válido");

export const habitDateSchema = z
  .string()
  .trim()
  .refine(isValidDateString, "Fecha no válida (usa formato YYYY-MM-DD)");

export const habitFrequencySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("daily") }),
  z.strictObject({
    kind: z.literal("weekly_count"),
    daysPerWeek: z.number().int().min(1).max(7),
  }),
  z.strictObject({
    kind: z.literal("specific_days"),
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1, "Selecciona al menos un día de la semana")
      .max(7)
      .refine((arr) => new Set(arr).size === arr.length, "Días duplicados en la frecuencia"),
  }),
]);

const nullableUuidSchema = z
  .union([z.null(), z.string().uuid("Identificador no válido")])
  .optional();

const nullableColorSchema = z
  .union([
    z.null(),
    z.string().trim().regex(HEX_COLOR_RE, "El color debe tener formato hexadecimal #RRGGBB"),
  ])
  .optional();

export const createHabitSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, "El nombre del hábito es obligatorio")
    .max(120, "El nombre no puede superar 120 caracteres")
    .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos"),
  description: z
    .string()
    .trim()
    .max(500, "La descripción no puede superar 500 caracteres")
    .refine(
      (v) => v === "" || isCleanDisplayText(v),
      "La descripción contiene caracteres no permitidos",
    )
    .default(""),
  frequency: habitFrequencySchema.default({ kind: "daily" }),
  targetPerPeriod: z.number().int().min(1).max(1000).default(1),
  startDate: habitDateSchema.default(() => formatUtcDate(new Date())),
  categoryId: nullableUuidSchema,
  color: nullableColorSchema,
});

export const updateHabitSchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(1, "El nombre del hábito es obligatorio")
      .max(120, "El nombre no puede superar 120 caracteres")
      .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos")
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, "La descripción no puede superar 500 caracteres")
      .refine(
        (v) => v === "" || isCleanDisplayText(v),
        "La descripción contiene caracteres no permitidos",
      )
      .optional(),
    frequency: habitFrequencySchema.optional(),
    targetPerPeriod: z.number().int().min(1).max(1000).optional(),
    startDate: habitDateSchema.optional(),
    categoryId: nullableUuidSchema,
    color: nullableColorSchema,
    archived: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.description !== undefined ||
      v.frequency !== undefined ||
      v.targetPerPeriod !== undefined ||
      v.startDate !== undefined ||
      v.categoryId !== undefined ||
      v.color !== undefined ||
      v.archived !== undefined,
    { message: "Debes indicar al menos un campo a actualizar" },
  );

export const upsertHabitLogSchema = z.strictObject({
  date: habitDateSchema,
  value: z.number().int().min(0).max(10_000),
});

export const listHabitsQuerySchema = z.strictObject({
  includeArchived: z.enum(["true", "false"]).optional(),
  categoryId: z.string().uuid("Identificador de categoría no válido").optional(),
});

export const listHabitLogsQuerySchema = z.strictObject({
  from: habitDateSchema.optional(),
  to: habitDateSchema.optional(),
});
