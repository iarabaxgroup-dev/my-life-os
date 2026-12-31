import { z } from "zod";
import { isCleanDisplayText } from "@/core/validation/text";

export const CATEGORY_MODULES = [
  "tasks",
  "calendar",
  "habits",
  "goals",
  "notes",
  "finance",
  "general",
] as const;
export type CategoryModule = (typeof CATEGORY_MODULES)[number];

export const PROJECT_STATUSES = ["active", "paused", "completed", "archived"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ICON_SLUG_RE = /^[a-z0-9-]{1,32}$/;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_UTC_SEC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const ISO_UTC_MS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_RE, "El color debe tener formato hexadecimal #RRGGBB");

export const iconSlugSchema = z
  .string()
  .trim()
  .regex(ICON_SLUG_RE, "El icono solo admite minúsculas, dígitos y guiones");

export const entityIdParamSchema = z.string().uuid("Identificador no válido");

export const createCategorySchema = z.strictObject({
  module: z.enum(CATEGORY_MODULES, { error: "Módulo de categoría no válido" }).default("general"),
  name: z
    .string()
    .trim()
    .min(1, "El nombre de la categoría es obligatorio")
    .max(60, "El nombre no puede superar 60 caracteres")
    .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos"),
  color: hexColorSchema.default("#3b82f6"),
  icon: iconSlugSchema.default("folder"),
});

export const updateCategorySchema = z
  .strictObject({
    module: z.enum(CATEGORY_MODULES).optional(),
    name: z
      .string()
      .trim()
      .min(1, "El nombre de la categoría es obligatorio")
      .max(60, "El nombre no puede superar 60 caracteres")
      .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos")
      .optional(),
    color: hexColorSchema.optional(),
    icon: iconSlugSchema.optional(),
  })
  .refine(
    (v) =>
      v.module !== undefined ||
      v.name !== undefined ||
      v.color !== undefined ||
      v.icon !== undefined,
    { message: "Debes indicar al menos un campo a actualizar" },
  );

export const createTagSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, "El nombre de la etiqueta es obligatorio")
    .max(40, "El nombre no puede superar 40 caracteres")
    .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos"),
});

export const updateTagSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, "El nombre de la etiqueta es obligatorio")
    .max(40, "El nombre no puede superar 40 caracteres")
    .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos"),
});

const dueDateInputSchema = z
  .union([
    z.null(),
    z
      .string()
      .trim()
      .refine(
        (v) =>
          (DATE_ONLY_RE.test(v) || ISO_UTC_SEC_RE.test(v) || ISO_UTC_MS_RE.test(v)) &&
          !Number.isNaN(Date.parse(v)),
        "Fecha límite no válida (usa formato ISO YYYY-MM-DD)",
      ),
  ])
  .optional();

export const createProjectSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, "El nombre del proyecto es obligatorio")
    .max(80, "El nombre no puede superar 80 caracteres")
    .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos"),
  description: z
    .string()
    .trim()
    .max(500, "La descripción no puede superar 500 caracteres")
    .refine(isCleanDisplayText, "La descripción contiene caracteres no permitidos")
    .default(""),
  status: z.enum(PROJECT_STATUSES, { error: "Estado de proyecto no válido" }).default("active"),
  color: hexColorSchema.default("#6366f1"),
  dueDate: dueDateInputSchema,
});

export const updateProjectSchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(1, "El nombre del proyecto es obligatorio")
      .max(80, "El nombre no puede superar 80 caracteres")
      .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos")
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, "La descripción no puede superar 500 caracteres")
      .refine(isCleanDisplayText, "La descripción contiene caracteres no permitidos")
      .optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    color: hexColorSchema.optional(),
    dueDate: dueDateInputSchema,
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.description !== undefined ||
      v.status !== undefined ||
      v.color !== undefined ||
      v.dueDate !== undefined,
    { message: "Debes indicar al menos un campo a actualizar" },
  );
