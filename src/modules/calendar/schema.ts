import { z } from "zod";
import { isCleanDisplayText } from "@/core/validation/text";
import { parseRRule } from "./rrule";

export { RRULE_FREQUENCIES, RRULE_WEEKDAYS } from "./schema-types";
export type {
  CalendarEventDto,
  CalendarOccurrenceDto,
  RRuleFrequency,
  RRuleWeekday,
} from "./schema-types";

// Regex planas sin grupos opcionales anidados (evita security/detect-unsafe-regex).
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_MINUTE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const ISO_UTC_SEC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const ISO_UTC_MS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ISO_OFFSET_SEC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const TZ_CHARS_RE = /^[A-Za-z0-9_/+.-]{1,64}$/;

export const MAX_RANGE_DAYS = 400;

export function isValidCalendarDateTime(value: string): boolean {
  const matches =
    DATE_ONLY_RE.test(value) ||
    LOCAL_MINUTE_RE.test(value) ||
    ISO_UTC_SEC_RE.test(value) ||
    ISO_UTC_MS_RE.test(value) ||
    ISO_OFFSET_SEC_RE.test(value);
  return matches && !Number.isNaN(Date.parse(value));
}

export function parseCalendarDateTime(raw: string): Date {
  if (DATE_ONLY_RE.test(raw)) return new Date(`${raw}T00:00:00.000Z`);
  if (LOCAL_MINUTE_RE.test(raw)) return new Date(`${raw}:00.000Z`);
  return new Date(raw);
}

export function isValidIanaTimeZone(tz: string): boolean {
  if (!TZ_CHARS_RE.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const calendarEventIdParamSchema = z.string().uuid("Identificador de evento no válido");

const dateTimeSchema = z
  .string()
  .trim()
  .refine(
    isValidCalendarDateTime,
    "Fecha de evento no válida (usa formato ISO YYYY-MM-DD, YYYY-MM-DDTHH:mm o UTC)",
  );

const nullableUuidSchema = z
  .union([z.null(), z.string().uuid("Identificador no válido")])
  .optional();

const nullableColorSchema = z
  .union([
    z.null(),
    z.string().trim().regex(HEX_COLOR_RE, "El color debe tener formato hexadecimal #RRGGBB"),
  ])
  .optional();

const nullableRRuleSchema = z
  .union([
    z.null(),
    z
      .string()
      .trim()
      .max(256, "La regla rrule no puede superar 256 caracteres")
      .refine((v) => v === "" || parseRRule(v) !== null, "Regla de recurrencia rrule no válida"),
  ])
  .optional();

const exdatesSchema = z
  .array(dateTimeSchema)
  .max(100, "Máximo 100 fechas excluidas por evento")
  .optional();

const timezoneSchema = z.string().trim().refine(isValidIanaTimeZone, "Zona horaria IANA no válida");

export const createCalendarEventSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1, "El título del evento es obligatorio")
      .max(160, "El título no puede superar 160 caracteres")
      .refine(isCleanDisplayText, "El título contiene caracteres no permitidos"),
    description: z
      .string()
      .trim()
      .max(2000, "La descripción no puede superar 2000 caracteres")
      .refine(
        (v) => v === "" || isCleanDisplayText(v),
        "La descripción contiene caracteres no permitidos",
      )
      .default(""),
    startAt: dateTimeSchema,
    endAt: dateTimeSchema,
    allDay: z.boolean().default(false),
    rrule: nullableRRuleSchema,
    exdates: exdatesSchema,
    timezone: timezoneSchema.default("UTC"),
    categoryId: nullableUuidSchema,
    color: nullableColorSchema,
    taskId: nullableUuidSchema,
  })
  .superRefine((data, ctx) => {
    const start = parseCalendarDateTime(data.startAt);
    const end = parseCalendarDateTime(data.endAt);
    if (end.getTime() < start.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "La fecha de fin debe ser igual o posterior a la de inicio",
      });
    }
  });

export const updateCalendarEventSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1, "El título del evento es obligatorio")
      .max(160, "El título no puede superar 160 caracteres")
      .refine(isCleanDisplayText, "El título contiene caracteres no permitidos")
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, "La descripción no puede superar 2000 caracteres")
      .refine(
        (v) => v === "" || isCleanDisplayText(v),
        "La descripción contiene caracteres no permitidos",
      )
      .optional(),
    startAt: dateTimeSchema.optional(),
    endAt: dateTimeSchema.optional(),
    allDay: z.boolean().optional(),
    rrule: nullableRRuleSchema,
    exdates: exdatesSchema,
    timezone: timezoneSchema.optional(),
    categoryId: nullableUuidSchema,
    color: nullableColorSchema,
    taskId: nullableUuidSchema,
  })
  .refine(
    (v) =>
      v.title !== undefined ||
      v.description !== undefined ||
      v.startAt !== undefined ||
      v.endAt !== undefined ||
      v.allDay !== undefined ||
      v.rrule !== undefined ||
      v.exdates !== undefined ||
      v.timezone !== undefined ||
      v.categoryId !== undefined ||
      v.color !== undefined ||
      v.taskId !== undefined,
    { message: "Debes indicar al menos un campo a actualizar" },
  );

export const listCalendarEventsQuerySchema = z
  .strictObject({
    from: dateTimeSchema.optional(),
    to: dateTimeSchema.optional(),
    categoryId: z.string().uuid("Identificador de categoría no válido").optional(),
    taskId: z.string().uuid("Identificador de tarea no válido").optional(),
  })
  .superRefine((data, ctx) => {
    if ((data.from && !data.to) || (!data.from && data.to)) {
      ctx.addIssue({
        code: "custom",
        path: ["from"],
        message: "Debes indicar tanto from como to para consultar por rango",
      });
      return;
    }
    if (data.from && data.to) {
      const fromD = parseCalendarDateTime(data.from);
      const toD = parseCalendarDateTime(data.to);
      if (toD.getTime() < fromD.getTime()) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: "El parámetro to debe ser igual o posterior a from",
        });
      }
      const diffDays = (toD.getTime() - fromD.getTime()) / 86_400_000;
      if (diffDays > MAX_RANGE_DAYS) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: `El rango máximo permitido es de ${MAX_RANGE_DAYS} días`,
        });
      }
    }
  });
