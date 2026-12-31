import { z } from "zod";
import { isCleanDisplayText } from "@/core/validation/text";

export const TASK_STATUSES = ["pending", "in_progress", "completed", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = [1, 2, 3, 4] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_UTC_SEC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const ISO_UTC_MS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export const taskIdParamSchema = z.string().uuid("Identificador de tarea no válido");

const nullableUuidSchema = z
  .union([z.null(), z.string().uuid("Identificador no válido")])
  .optional();

const nullableDateTimeSchema = z
  .union([
    z.null(),
    z
      .string()
      .trim()
      .refine(
        (v) =>
          (DATE_ONLY_RE.test(v) || ISO_UTC_SEC_RE.test(v) || ISO_UTC_MS_RE.test(v)) &&
          !Number.isNaN(Date.parse(v)),
        "Fecha no válida (usa formato ISO YYYY-MM-DD o UTC)",
      ),
  ])
  .optional();

const tagIdsSchema = z
  .array(z.string().uuid("Identificador de etiqueta no válido"))
  .max(20, "Máximo 20 etiquetas por tarea")
  .optional();

export const createTaskSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1, "El título de la tarea es obligatorio")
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
  status: z.enum(TASK_STATUSES, { error: "Estado de tarea no válido" }).default("pending"),
  priority: z
    .number()
    .int("La prioridad debe ser un entero entre 1 y 4")
    .min(1, "La prioridad mínima es 1")
    .max(4, "La prioridad máxima es 4")
    .default(3),
  projectId: nullableUuidSchema,
  parentId: nullableUuidSchema,
  categoryId: nullableUuidSchema,
  dueAt: nullableDateTimeSchema,
  startAt: nullableDateTimeSchema,
  position: z.number().int().min(0).max(100_000).default(0),
  tagIds: tagIdsSchema,
});

export const updateTaskSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1, "El título de la tarea es obligatorio")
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
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.number().int().min(1).max(4).optional(),
    projectId: nullableUuidSchema,
    parentId: nullableUuidSchema,
    categoryId: nullableUuidSchema,
    dueAt: nullableDateTimeSchema,
    startAt: nullableDateTimeSchema,
    position: z.number().int().min(0).max(100_000).optional(),
    tagIds: tagIdsSchema,
  })
  .refine(
    (v) =>
      v.title !== undefined ||
      v.description !== undefined ||
      v.status !== undefined ||
      v.priority !== undefined ||
      v.projectId !== undefined ||
      v.parentId !== undefined ||
      v.categoryId !== undefined ||
      v.dueAt !== undefined ||
      v.startAt !== undefined ||
      v.position !== undefined ||
      v.tagIds !== undefined,
    { message: "Debes indicar al menos un campo a actualizar" },
  );

export const listTasksQuerySchema = z.strictObject({
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.coerce.number().int().min(1).max(4).optional(),
  projectId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  tagId: z.string().uuid().optional(),
  parentId: z.union([z.literal("root"), z.string().uuid()]).optional(),
  q: z.string().trim().max(100).optional(),
});
