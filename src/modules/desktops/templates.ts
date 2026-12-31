import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/core/errors";
import { isCleanDisplayText } from "@/core/validation/text";
import {
  validateWidgetInstanceInput,
  widgetLayoutsSchema,
  type WidgetInstanceDto,
  type WidgetLayouts,
} from "@/modules/widgets";
import {
  DEFAULT_DESKTOP_BACKGROUND,
  desktopBackgroundSchema,
  normalizeDesktopBackground,
  type DesktopBackground,
} from "./background";
import {
  assertBackgroundFileAccessible,
  lockUserDesktops,
  toDesktopDto,
  type DesktopAuditMeta,
  type DesktopContext,
  type DesktopDto,
} from "./service";
import { captureDesktopSnapshotTx } from "./snapshots";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEMPLATE_NOT_FOUND = "Plantilla no encontrada";
const DESKTOP_NOT_FOUND = "Escritorio no encontrado";
export const MAX_USER_TEMPLATES = 50;

const templateWidgetSchema = z.strictObject({
  type: z.string().min(1).max(64),
  size: z.enum(["S", "M", "L", "XL"]),
  layouts: widgetLayoutsSchema,
  config: z.record(z.string(), z.unknown()).default({}),
  appearance: z.record(z.string(), z.unknown()).default({}),
  hidden: z.boolean().default(false),
});

export const desktopTemplateDataSchema = z.strictObject({
  version: z.literal(1).default(1),
  background: desktopBackgroundSchema.default(DEFAULT_DESKTOP_BACKGROUND),
  widgets: z.array(templateWidgetSchema).max(64).default([]),
});

export type DesktopTemplateData = z.infer<typeof desktopTemplateDataSchema>;

const templateNameSchema = z
  .string()
  .trim()
  .min(1, "El nombre de la plantilla es obligatorio")
  .max(60, "El nombre no puede superar 60 caracteres")
  .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos");

const templateDescriptionSchema = z
  .string()
  .trim()
  .max(200, "La descripción no puede superar 200 caracteres")
  .refine(isCleanDisplayText, "La descripción contiene caracteres no permitidos");

export const createDesktopTemplateSchema = z
  .strictObject({
    name: templateNameSchema,
    description: templateDescriptionSchema.optional(),
    sourceDesktopId: z.string().uuid("ID de escritorio de origen no válido").optional(),
    data: desktopTemplateDataSchema.optional(),
  })
  .refine((v) => !(v.sourceDesktopId && v.data), {
    message: "Indica un escritorio de origen o datos explícitos, no ambos",
    path: ["sourceDesktopId"],
  });

export const applyDesktopTemplateSchema = z.strictObject({
  desktopId: z.string().uuid("ID de escritorio no válido"),
});

export interface DesktopTemplateDto {
  id: string;
  slug: string | null;
  name: string;
  description: string;
  isSystem: boolean;
  widgetCount: number;
  background: DesktopBackground;
  createdAt: string;
  updatedAt: string;
}

export interface ApplyDesktopTemplateResult {
  desktop: DesktopDto;
  widgets: WidgetInstanceDto[];
  layoutVersion: number;
  preApplySnapshotId: string;
}

export interface SystemTemplateSeed {
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly data: DesktopTemplateData;
}

/** Cinco plantillas de sistema de F2-10 con widgets válidos del registro. */
export const SYSTEM_DESKTOP_TEMPLATES: readonly SystemTemplateSeed[] = [
  {
    slug: "system-general",
    name: "General",
    description: "Vista equilibrada con reloj, notas rápidas y accesos esenciales.",
    data: {
      version: 1,
      background: { kind: "preset", preset: "aurora", dim: 0.15 },
      widgets: [
        {
          type: "clock",
          size: "S",
          layouts: {
            lg: { x: 0, y: 0, w: 3, h: 2 },
            md: { x: 0, y: 0, w: 4, h: 2 },
            sm: { x: 0, y: 0, w: 4, h: 2 },
          },
          config: { format24h: true, showSeconds: false, showDate: true },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
        {
          type: "quick-notes",
          size: "M",
          layouts: {
            lg: { x: 3, y: 0, w: 5, h: 3 },
            md: { x: 4, y: 0, w: 4, h: 3 },
            sm: { x: 0, y: 2, w: 4, h: 3 },
          },
          config: { title: "Notas del día", placeholder: "Anota lo más importante…" },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
        {
          type: "quick-launcher",
          size: "M",
          layouts: {
            lg: { x: 8, y: 0, w: 4, h: 3 },
            md: { x: 0, y: 3, w: 8, h: 3 },
            sm: { x: 0, y: 5, w: 4, h: 3 },
          },
          config: {
            columns: 2,
            items: [
              { label: "Finanzas", href: "/finanzas" },
              { label: "Segundo cerebro", href: "/segundo-cerebro" },
            ],
          },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
      ],
    },
  },
  {
    slug: "system-organizacion",
    name: "Organización",
    description: "Enfoque diario con reloj, tablero de prioridades y accesos de trabajo.",
    data: {
      version: 1,
      background: { kind: "preset", preset: "ocean", dim: 0.1 },
      widgets: [
        {
          type: "clock",
          size: "S",
          layouts: {
            lg: { x: 0, y: 0, w: 3, h: 2 },
            md: { x: 0, y: 0, w: 4, h: 2 },
            sm: { x: 0, y: 0, w: 4, h: 2 },
          },
          config: { format24h: true, showSeconds: true, showDate: true },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
        {
          type: "quick-notes",
          size: "L",
          layouts: {
            lg: { x: 3, y: 0, w: 9, h: 4 },
            md: { x: 0, y: 2, w: 8, h: 4 },
            sm: { x: 0, y: 2, w: 4, h: 3 },
          },
          config: { title: "Prioridades de la semana", placeholder: "1. Tarea clave…" },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
      ],
    },
  },
  {
    slug: "system-personal",
    name: "Personal",
    description: "Espacio sereno para diario personal, ideas y accesos favoritos.",
    data: {
      version: 1,
      background: { kind: "preset", preset: "sunset", dim: 0.2 },
      widgets: [
        {
          type: "quick-notes",
          size: "L",
          layouts: {
            lg: { x: 0, y: 0, w: 6, h: 4 },
            md: { x: 0, y: 0, w: 8, h: 4 },
            sm: { x: 0, y: 0, w: 4, h: 3 },
          },
          config: { title: "Diario e ideas", placeholder: "Pensamientos, lecturas, planes…" },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
        {
          type: "quick-launcher",
          size: "M",
          layouts: {
            lg: { x: 6, y: 0, w: 6, h: 3 },
            md: { x: 0, y: 4, w: 8, h: 3 },
            sm: { x: 0, y: 3, w: 4, h: 3 },
          },
          config: {
            columns: 2,
            items: [
              { label: "Favoritos", href: "/favoritos" },
              { label: "Configuración", href: "/configuracion" },
            ],
          },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
      ],
    },
  },
  {
    slug: "system-finanzas",
    name: "Finanzas",
    description: "Acceso rápido a cuentas, gastos y notas de presupuesto mensual.",
    data: {
      version: 1,
      background: { kind: "gradient", from: "#0f172a", to: "#134e4a", angle: 135, dim: 0.15 },
      widgets: [
        {
          type: "quick-launcher",
          size: "M",
          layouts: {
            lg: { x: 0, y: 0, w: 5, h: 3 },
            md: { x: 0, y: 0, w: 4, h: 3 },
            sm: { x: 0, y: 0, w: 4, h: 3 },
          },
          config: {
            columns: 2,
            items: [
              { label: "Panel Finanzas", href: "/finanzas" },
              { label: "Inicio", href: "/inicio" },
            ],
          },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
        {
          type: "quick-notes",
          size: "L",
          layouts: {
            lg: { x: 5, y: 0, w: 7, h: 4 },
            md: { x: 4, y: 0, w: 4, h: 4 },
            sm: { x: 0, y: 3, w: 4, h: 3 },
          },
          config: {
            title: "Notas de presupuesto",
            placeholder: "Recordatorios de pagos y ahorro…",
          },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
      ],
    },
  },
  {
    slug: "system-cocina",
    name: "Cocina",
    description: "Menú semanal, lista de la compra rápida y reloj visible.",
    data: {
      version: 1,
      background: { kind: "preset", preset: "sand", dim: 0.12 },
      widgets: [
        {
          type: "clock",
          size: "M",
          layouts: {
            lg: { x: 0, y: 0, w: 4, h: 3 },
            md: { x: 0, y: 0, w: 4, h: 3 },
            sm: { x: 0, y: 0, w: 4, h: 2 },
          },
          config: { format24h: true, showSeconds: false, showDate: true },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
        {
          type: "quick-notes",
          size: "L",
          layouts: {
            lg: { x: 4, y: 0, w: 8, h: 4 },
            md: { x: 4, y: 0, w: 4, h: 4 },
            sm: { x: 0, y: 2, w: 4, h: 3 },
          },
          config: { title: "Menú y lista de la compra", placeholder: "Ingredientes pendientes…" },
          appearance: { variant: "default", accent: null, showHeader: true },
          hidden: false,
        },
      ],
    },
  },
];

function requireUuid(raw: unknown, notFoundMessage: string): string {
  if (typeof raw !== "string" || !UUID_RE.test(raw)) {
    throw new NotFoundError(notFoundMessage);
  }
  return raw.toLowerCase();
}

function activeDesktopWhere(userId: string) {
  return {
    userId,
    deletedAt: null,
    space: {
      deletedAt: null,
      members: { some: { userId } },
    },
  };
}

function toTemplateDto(row: {
  id: string;
  ownerId: string | null;
  slug: string | null;
  name: string;
  description: string;
  data: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
}): DesktopTemplateDto {
  const parsed = desktopTemplateDataSchema.safeParse(row.data);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    isSystem: row.ownerId === null,
    widgetCount: parsed.success ? parsed.data.widgets.length : 0,
    background: parsed.success ? parsed.data.background : DEFAULT_DESKTOP_BACKGROUND,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Garantiza de forma idempotente que existen las 5 plantillas de sistema (funciona bajo mylifeos_app). */
export async function ensureSystemTemplates(
  db: PrismaClient | Prisma.TransactionClient,
): Promise<void> {
  await db.desktopTemplate.createMany({
    data: SYSTEM_DESKTOP_TEMPLATES.map((tpl) => ({
      ownerId: null,
      slug: tpl.slug,
      name: tpl.name,
      description: tpl.description,
      data: tpl.data as unknown as Prisma.InputJsonValue,
    })),
    skipDuplicates: true,
  });
}

function validateTemplateWidgets(rawWidgets: DesktopTemplateData["widgets"]): Array<{
  type: string;
  size: "S" | "M" | "L" | "XL";
  layouts: WidgetLayouts;
  config: Record<string, unknown>;
  appearance: Record<string, unknown>;
  hidden: boolean;
}> {
  return rawWidgets.map((w) => {
    const checked = validateWidgetInstanceInput({
      type: w.type,
      size: w.size,
      config: w.config,
      appearance: w.appearance,
      hidden: w.hidden,
    });
    return {
      type: checked.type,
      size: checked.size,
      layouts: w.layouts as WidgetLayouts,
      config: checked.config,
      appearance: checked.appearance as unknown as Record<string, unknown>,
      hidden: checked.hidden,
    };
  });
}

async function resolveSafeBackground(
  tx: Prisma.TransactionClient,
  spaceId: string,
  background: DesktopBackground,
): Promise<DesktopBackground> {
  if (background.kind !== "image") return background;
  const file = await tx.fileObject.findFirst({
    where: {
      id: background.fileId,
      spaceId,
      deletedAt: null,
      mimeType: { startsWith: "image/" },
    },
    select: { id: true },
  });
  return file ? background : DEFAULT_DESKTOP_BACKGROUND;
}

/** Lista plantillas de sistema + plantillas propias del usuario autenticado. */
export async function listDesktopTemplates(
  db: PrismaClient,
  ctx: DesktopContext,
): Promise<{ templates: DesktopTemplateDto[] }> {
  await ensureSystemTemplates(db);
  const rows = await db.desktopTemplate.findMany({
    where: {
      OR: [{ ownerId: null }, { ownerId: ctx.userId }],
    },
    orderBy: [{ createdAt: "asc" }],
  });
  const systemOrder = new Map(SYSTEM_DESKTOP_TEMPLATES.map((t, idx) => [t.slug, idx]));
  const systemRows = rows
    .filter((r) => r.ownerId === null)
    .sort((a, b) => (systemOrder.get(a.slug ?? "") ?? 99) - (systemOrder.get(b.slug ?? "") ?? 99));
  const userRows = rows
    .filter((r) => r.ownerId !== null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return { templates: [...systemRows, ...userRows].map(toTemplateDto) };
}

/** Crea una plantilla propia: guardando un escritorio actual o desde cero/datos explícitos. */
export async function createDesktopTemplate(
  db: PrismaClient,
  ctx: DesktopContext,
  rawInput: unknown,
  meta: DesktopAuditMeta = {},
): Promise<{ template: DesktopTemplateDto }> {
  const parsed = createDesktopTemplateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de plantilla no válidos");
  }
  const input = parsed.data;

  const template = await db.$transaction(async (tx) => {
    const ownedCount = await tx.desktopTemplate.count({ where: { ownerId: ctx.userId } });
    if (ownedCount >= MAX_USER_TEMPLATES) {
      throw new ValidationError(
        `Has alcanzado el límite de ${MAX_USER_TEMPLATES} plantillas propias`,
      );
    }

    let data: DesktopTemplateData;
    let spaceId: string | null = null;

    if (input.sourceDesktopId) {
      const desktop = await tx.desktop.findFirst({
        where: { id: input.sourceDesktopId.toLowerCase(), ...activeDesktopWhere(ctx.userId) },
      });
      if (!desktop) throw new NotFoundError(DESKTOP_NOT_FOUND);
      spaceId = desktop.spaceId;

      const widgets = await tx.widgetInstance.findMany({
        where: { desktopId: desktop.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      data = {
        version: 1,
        background: normalizeDesktopBackground(desktop.background),
        widgets: widgets.map((w) => ({
          type: w.type,
          size: w.size as "S" | "M" | "L" | "XL",
          layouts: widgetLayoutsSchema.parse(w.layouts),
          config:
            w.config && typeof w.config === "object" && !Array.isArray(w.config)
              ? (w.config as Record<string, unknown>)
              : {},
          appearance:
            w.appearance && typeof w.appearance === "object" && !Array.isArray(w.appearance)
              ? (w.appearance as Record<string, unknown>)
              : {},
          hidden: w.hidden,
        })),
      };
    } else {
      const explicit = input.data ?? {
        version: 1 as const,
        background: DEFAULT_DESKTOP_BACKGROUND,
        widgets: [],
      };
      if (explicit.background.kind === "image") {
        const space = await tx.space.findFirst({
          where: {
            deletedAt: null,
            OR: [{ ownerId: ctx.userId }, { members: { some: { userId: ctx.userId } } }],
          },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        });
        if (!space) throw new NotFoundError(DESKTOP_NOT_FOUND);
        spaceId = space.id;
        await assertBackgroundFileAccessible(tx, space.id, explicit.background);
      }
      const validated = validateTemplateWidgets(explicit.widgets);
      data = {
        version: 1,
        background: explicit.background,
        widgets: validated,
      };
    }

    const created = await tx.desktopTemplate.create({
      data: {
        ownerId: ctx.userId,
        slug: null,
        name: input.name,
        description: input.description ?? "",
        data: data as unknown as Prisma.InputJsonValue,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "desktop.template.created",
        entityType: "DesktopTemplate",
        entityId: created.id,
        ip: meta.ip ?? null,
        metadata: {
          sourceDesktopId: input.sourceDesktopId ?? null,
          widgetCount: data.widgets.length,
        },
      },
    });

    return toTemplateDto(created);
  });

  return { template };
}

/** Elimina una plantilla propia. Las plantillas de sistema o ajenas devuelven 404 (D-022). */
export async function deleteDesktopTemplate(
  db: PrismaClient,
  ctx: DesktopContext,
  rawTemplateId: unknown,
  meta: DesktopAuditMeta = {},
): Promise<{ deletedId: string }> {
  const id = requireUuid(rawTemplateId, TEMPLATE_NOT_FOUND);

  return db.$transaction(async (tx) => {
    const existing = await tx.desktopTemplate.findFirst({
      where: { id, ownerId: ctx.userId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundError(TEMPLATE_NOT_FOUND);

    await tx.desktopTemplate.delete({ where: { id: existing.id } });
    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        action: "desktop.template.deleted",
        entityType: "DesktopTemplate",
        entityId: existing.id,
        ip: meta.ip ?? null,
      },
    });
    return { deletedId: existing.id };
  });
}

/**
 * Resuelve una plantilla accesible (de sistema o propia) para aplicarla al crear un nuevo escritorio.
 */
export async function resolveTemplateForNewDesktopTx(
  tx: Prisma.TransactionClient,
  userId: string,
  spaceId: string,
  rawTemplateId: string,
): Promise<{
  background: DesktopBackground;
  widgets: ReturnType<typeof validateTemplateWidgets>;
}> {
  const id = requireUuid(rawTemplateId, TEMPLATE_NOT_FOUND);
  await ensureSystemTemplates(tx);
  const tpl = await tx.desktopTemplate.findFirst({
    where: {
      id,
      OR: [{ ownerId: null }, { ownerId: userId }],
    },
  });
  if (!tpl) throw new NotFoundError(TEMPLATE_NOT_FOUND);
  const parsed = desktopTemplateDataSchema.safeParse(tpl.data);
  if (!parsed.success) {
    throw new ValidationError("La plantilla tiene un formato no válido");
  }
  const widgets = validateTemplateWidgets(parsed.data.widgets);
  const background = await resolveSafeBackground(tx, spaceId, parsed.data.background);
  return { background, widgets };
}

/**
 * Aplica una plantilla (de sistema o propia) a un escritorio existente.
 * Crea obligatoriamente una instantánea previa (`pre_template`) e incrementa `layoutVersion`.
 */
export async function applyDesktopTemplate(
  db: PrismaClient,
  ctx: DesktopContext,
  rawTemplateId: unknown,
  rawInput: unknown,
  meta: DesktopAuditMeta = {},
): Promise<ApplyDesktopTemplateResult> {
  const templateId = requireUuid(rawTemplateId, TEMPLATE_NOT_FOUND);
  const parsedInput = applyDesktopTemplateSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    throw ValidationError.fromZod(parsedInput.error.issues, "Datos de aplicación no válidos");
  }
  const desktopId = parsedInput.data.desktopId.toLowerCase();

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    await ensureSystemTemplates(tx);

    const [tpl, desktop] = await Promise.all([
      tx.desktopTemplate.findFirst({
        where: {
          id: templateId,
          OR: [{ ownerId: null }, { ownerId: ctx.userId }],
        },
      }),
      tx.desktop.findFirst({
        where: { id: desktopId, ...activeDesktopWhere(ctx.userId) },
      }),
    ]);

    if (!tpl) throw new NotFoundError(TEMPLATE_NOT_FOUND);
    if (!desktop) throw new NotFoundError(DESKTOP_NOT_FOUND);

    const parsedData = desktopTemplateDataSchema.safeParse(tpl.data);
    if (!parsedData.success) {
      throw new ValidationError("La plantilla tiene un formato no válido");
    }

    const validatedWidgets = validateTemplateWidgets(parsedData.data.widgets);

    // Instantánea previa obligatoria antes de sobreescribir el escritorio
    const preSnap = await captureDesktopSnapshotTx(
      tx,
      desktop.id,
      "pre_template",
      `Antes de «${tpl.name}»`,
    );

    const background = await resolveSafeBackground(tx, desktop.spaceId, parsedData.data.background);

    const updatedDesktop = await tx.desktop.update({
      where: { id: desktop.id },
      data: {
        background: background as unknown as Prisma.InputJsonValue,
        layoutVersion: { increment: 1 },
      },
    });

    await tx.widgetInstance.deleteMany({ where: { desktopId: desktop.id } });

    const createdWidgets: WidgetInstanceDto[] = [];
    for (const w of validatedWidgets) {
      const row = await tx.widgetInstance.create({
        data: {
          desktopId: desktop.id,
          type: w.type,
          size: w.size,
          layouts: w.layouts as unknown as Prisma.InputJsonValue,
          config: w.config as unknown as Prisma.InputJsonValue,
          appearance: w.appearance as unknown as Prisma.InputJsonValue,
          hidden: w.hidden,
        },
      });
      createdWidgets.push({
        id: row.id,
        desktopId: row.desktopId,
        type: row.type,
        size: row.size as WidgetInstanceDto["size"],
        layouts: widgetLayoutsSchema.parse(row.layouts),
        config: row.config as Record<string, unknown>,
        appearance: row.appearance as unknown as WidgetInstanceDto["appearance"],
        hidden: row.hidden,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      });
    }

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: desktop.spaceId,
        action: "desktop.template.applied",
        entityType: "Desktop",
        entityId: desktop.id,
        ip: meta.ip ?? null,
        metadata: {
          templateId: tpl.id,
          templateName: tpl.name,
          preApplySnapshotId: preSnap.id,
          layoutVersion: updatedDesktop.layoutVersion,
          widgetCount: createdWidgets.length,
        },
      },
    });

    return {
      desktop: toDesktopDto(updatedDesktop),
      widgets: createdWidgets,
      layoutVersion: updatedDesktop.layoutVersion,
      preApplySnapshotId: preSnap.id,
    };
  });
}
