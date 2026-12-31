// Solo servidor (F2-04). Servicio de instancias de widgets y guardado de layout (D-022, D-028, D-040).
import type { Prisma, PrismaClient, WidgetInstance } from "@prisma/client";
import { z } from "zod";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors";
import { colsForBreakpoint, hasLayoutOverlaps } from "@/modules/desktops/grid-config";
import {
  lockUserDesktops,
  type DesktopAuditMeta,
  type DesktopContext,
} from "@/modules/desktops/service";
import { desktopIdSchema } from "@/modules/desktops/schema";
import {
  assertDesktopLayoutsValid,
  findNextFreePosition,
  rectForBreakpoint,
  validateWidgetLayoutsForDefinition,
  widgetLayoutsSchema,
  type WidgetLayouts,
} from "./layout";
import {
  DEFAULT_WIDGET_APPEARANCE,
  assertWidgetDefinition,
  getDefaultWidgetConfig,
  resolveWidgetDimensions,
  validateWidgetConfig,
  validateWidgetInstanceInput,
  widgetAppearanceSchema,
  widgetSizeSchema,
  type WidgetAppearance,
  type WidgetSize,
} from "./registry";

export interface WidgetInstanceDto {
  id: string;
  desktopId: string;
  type: string;
  size: WidgetSize;
  layouts: WidgetLayouts;
  config: Record<string, unknown>;
  appearance: WidgetAppearance;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
}

const DESKTOP_NOT_FOUND = "Escritorio no encontrado";
const WIDGET_NOT_FOUND = "Widget no encontrado";
const MAX_WIDGETS_PER_DESKTOP = 40;

const widgetIdSchema = z.string().uuid("Identificador de widget no válido");

function requirePathDesktopId(rawId: unknown): string {
  const parsed = desktopIdSchema.safeParse(rawId);
  if (!parsed.success) throw new NotFoundError(DESKTOP_NOT_FOUND);
  return parsed.data;
}

function requirePathWidgetId(rawId: unknown): string {
  const parsed = widgetIdSchema.safeParse(rawId);
  if (!parsed.success) throw new NotFoundError(WIDGET_NOT_FOUND);
  return parsed.data;
}

function activeDesktopFilter(userId: string): Prisma.DesktopWhereInput {
  return {
    userId,
    deletedAt: null,
    space: { deletedAt: null, members: { some: { userId } } },
  };
}

export function toWidgetInstanceDto(row: WidgetInstance): WidgetInstanceDto {
  const sizeParsed = widgetSizeSchema.safeParse(row.size);
  const size: WidgetSize = sizeParsed.success ? sizeParsed.data : "M";
  const layoutsParsed = widgetLayoutsSchema.safeParse(row.layouts);
  const fallbackDims = {
    lg: resolveWidgetDimensions(row.type, size, "lg"),
    md: resolveWidgetDimensions(row.type, size, "md"),
    sm: resolveWidgetDimensions(row.type, size, "sm"),
  };
  const layouts: WidgetLayouts = layoutsParsed.success
    ? layoutsParsed.data
    : {
        lg: { x: 0, y: 0, w: fallbackDims.lg.w, h: fallbackDims.lg.h },
        md: { x: 0, y: 0, w: fallbackDims.md.w, h: fallbackDims.md.h },
        sm: { x: 0, y: 0, w: fallbackDims.sm.w, h: fallbackDims.sm.h },
      };

  const appearanceParsed = widgetAppearanceSchema.safeParse(row.appearance);
  const appearance: WidgetAppearance = appearanceParsed.success
    ? appearanceParsed.data
    : { ...DEFAULT_WIDGET_APPEARANCE };

  const config =
    row.config && typeof row.config === "object" && !Array.isArray(row.config)
      ? (row.config as Record<string, unknown>)
      : getDefaultWidgetConfig(row.type);

  return {
    id: row.id,
    desktopId: row.desktopId,
    type: row.type,
    size,
    layouts,
    config,
    appearance,
    hidden: row.hidden,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const createWidgetBodySchema = z.strictObject({
  type: z.string().min(1, "El tipo de widget es obligatorio").max(64),
  size: widgetSizeSchema.optional(),
  config: z.unknown().optional(),
  hidden: z.boolean().optional(),
  appearance: widgetAppearanceSchema.partial().optional(),
  layouts: widgetLayoutsSchema.optional(),
});

const updateWidgetBodySchema = z
  .strictObject({
    size: widgetSizeSchema.optional(),
    config: z.unknown().optional(),
    hidden: z.boolean().optional(),
    appearance: widgetAppearanceSchema.partial().optional(),
    layouts: widgetLayoutsSchema.optional(),
  })
  .refine(
    (v) =>
      v.size !== undefined ||
      v.config !== undefined ||
      v.hidden !== undefined ||
      v.appearance !== undefined ||
      v.layouts !== undefined,
    { message: "Indica al menos un campo para actualizar el widget" },
  );

const updateDesktopLayoutBodySchema = z.strictObject({
  layoutVersion: z.number().int().min(1).optional(),
  widgets: z
    .array(
      z.strictObject({
        id: widgetIdSchema,
        layouts: widgetLayoutsSchema,
      }),
    )
    .max(MAX_WIDGETS_PER_DESKTOP),
});

export async function listDesktopWidgets(
  db: PrismaClient,
  ctx: DesktopContext,
  rawDesktopId: unknown,
): Promise<{ desktopId: string; layoutVersion: number; widgets: WidgetInstanceDto[] }> {
  const desktopId = requirePathDesktopId(rawDesktopId);
  const desktop = await db.desktop.findFirst({
    where: { id: desktopId, ...activeDesktopFilter(ctx.userId) },
    include: { widgets: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
  });
  if (!desktop) throw new NotFoundError(DESKTOP_NOT_FOUND);
  return {
    desktopId: desktop.id,
    layoutVersion: desktop.layoutVersion,
    widgets: desktop.widgets.map(toWidgetInstanceDto),
  };
}

export async function createWidgetInstance(
  db: PrismaClient,
  ctx: DesktopContext,
  rawDesktopId: unknown,
  input: unknown,
  meta: DesktopAuditMeta = {},
): Promise<{ widget: WidgetInstanceDto; layoutVersion: number }> {
  const desktopId = requirePathDesktopId(rawDesktopId);
  const envelope = createWidgetBodySchema.safeParse(input);
  if (!envelope.success) {
    throw ValidationError.fromZod(envelope.error.issues, "Datos de widget no válidos");
  }

  const validated = validateWidgetInstanceInput({
    type: envelope.data.type,
    ...(envelope.data.size !== undefined ? { size: envelope.data.size } : {}),
    ...(envelope.data.config !== undefined ? { config: envelope.data.config } : {}),
    ...(envelope.data.hidden !== undefined ? { hidden: envelope.data.hidden } : {}),
    ...(envelope.data.appearance !== undefined ? { appearance: envelope.data.appearance } : {}),
  });

  const explicitLayouts =
    envelope.data.layouts !== undefined
      ? validateWidgetLayoutsForDefinition(validated.type, validated.size, envelope.data.layouts)
      : null;

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const desktop = await tx.desktop.findFirst({
      where: { id: desktopId, ...activeDesktopFilter(ctx.userId) },
      include: { widgets: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    });
    if (!desktop) throw new NotFoundError(DESKTOP_NOT_FOUND);

    if (desktop.widgets.length >= MAX_WIDGETS_PER_DESKTOP) {
      throw new ConflictError(
        `Has alcanzado el máximo de ${MAX_WIDGETS_PER_DESKTOP} widgets en este escritorio`,
      );
    }

    const existingDtos = desktop.widgets.map(toWidgetInstanceDto);
    const layouts: WidgetLayouts = explicitLayouts ?? {
      lg: findNextFreePosition(
        existingDtos.map((w) => w.layouts.lg),
        resolveWidgetDimensions(validated.type, validated.size, "lg").w,
        resolveWidgetDimensions(validated.type, validated.size, "lg").h,
        colsForBreakpoint("lg"),
      ),
      md: findNextFreePosition(
        existingDtos.map((w) => w.layouts.md),
        resolveWidgetDimensions(validated.type, validated.size, "md").w,
        resolveWidgetDimensions(validated.type, validated.size, "md").h,
        colsForBreakpoint("md"),
      ),
      sm: findNextFreePosition(
        existingDtos.map((w) => w.layouts.sm),
        resolveWidgetDimensions(validated.type, validated.size, "sm").w,
        resolveWidgetDimensions(validated.type, validated.size, "sm").h,
        colsForBreakpoint("sm"),
      ),
    };

    if (explicitLayouts) {
      assertDesktopLayoutsValid([
        ...existingDtos.map((w) => ({ id: w.id, layouts: w.layouts })),
        { id: "new-widget", layouts },
      ]);
    }

    const created = await tx.widgetInstance.create({
      data: {
        desktopId: desktop.id,
        type: validated.type,
        size: validated.size,
        layouts: layouts as unknown as Prisma.InputJsonValue,
        config: validated.config as Prisma.InputJsonValue,
        appearance: validated.appearance as unknown as Prisma.InputJsonValue,
        hidden: validated.hidden,
      },
    });

    const updatedDesktop = await tx.desktop.update({
      where: { id: desktop.id },
      data: { layoutVersion: { increment: 1 } },
      select: { layoutVersion: true },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: desktop.spaceId,
        action: "widget.created",
        entityType: "WidgetInstance",
        entityId: created.id,
        ip: meta.ip ?? null,
        metadata: { desktopId: desktop.id, type: validated.type, size: validated.size },
      },
    });

    return {
      widget: toWidgetInstanceDto(created),
      layoutVersion: updatedDesktop.layoutVersion,
    };
  });
}

export async function updateWidgetInstance(
  db: PrismaClient,
  ctx: DesktopContext,
  rawWidgetId: unknown,
  input: unknown,
  meta: DesktopAuditMeta = {},
): Promise<{ widget: WidgetInstanceDto; layoutVersion: number }> {
  const widgetId = requirePathWidgetId(rawWidgetId);
  const parsed = updateWidgetBodySchema.safeParse(input);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Actualización de widget no válida");
  }
  const patch = parsed.data;

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const row = await tx.widgetInstance.findFirst({
      where: {
        id: widgetId,
        desktop: activeDesktopFilter(ctx.userId),
      },
      include: { desktop: { select: { id: true, spaceId: true, layoutVersion: true } } },
    });
    if (!row) throw new NotFoundError(WIDGET_NOT_FOUND);

    const current = toWidgetInstanceDto(row);
    const def = assertWidgetDefinition(current.type);
    const nextSize = patch.size ?? current.size;
    if (!def.allowedSizes.includes(nextSize)) {
      throw new ValidationError(
        `El tamaño ${nextSize} no está permitido para el widget ${def.type}`,
        {
          details: [
            {
              path: ["size"],
              code: "custom",
              message: `Tamaños permitidos: ${def.allowedSizes.join(", ")}`,
            },
          ],
        },
      );
    }

    const nextConfig =
      patch.config !== undefined
        ? validateWidgetConfig(current.type, patch.config)
        : current.config;

    let nextAppearance = current.appearance;
    if (patch.appearance !== undefined) {
      const merged = widgetAppearanceSchema.safeParse({
        ...current.appearance,
        ...patch.appearance,
      });
      if (!merged.success) {
        throw ValidationError.fromZod(merged.error.issues, "Apariencia de widget no válida");
      }
      nextAppearance = merged.data;
    }

    const layoutChanged =
      patch.layouts !== undefined || (patch.size !== undefined && patch.size !== current.size);
    let nextLayouts = current.layouts;

    if (layoutChanged) {
      const siblingRows = await tx.widgetInstance.findMany({
        where: { desktopId: row.desktop.id, id: { not: row.id } },
        select: { id: true, layouts: true },
      });
      const siblings = siblingRows.map((s) => ({
        id: s.id,
        layouts: widgetLayoutsSchema.parse(s.layouts),
      }));

      if (patch.layouts !== undefined) {
        nextLayouts = validateWidgetLayoutsForDefinition(current.type, nextSize, patch.layouts);
      } else {
        // Al cambiar el preset de tamaño, ajustamos cada breakpoint dentro de sus límites y, si solapa con hermanos, recolocamos en hueco libre (CR80-1).
        const adjust = (bp: "lg" | "md" | "sm") => {
          const dims = resolveWidgetDimensions(current.type, nextSize, bp);
          const cols = colsForBreakpoint(bp);
          const cur = rectForBreakpoint(current.layouts, bp);
          const w = Math.min(Math.max(dims.w, dims.minW), Math.min(dims.maxW, cols));
          const h = Math.min(Math.max(dims.h, dims.minH), dims.maxH);
          const x = Math.min(cur.x, Math.max(0, cols - w));
          const candidate = { x, y: cur.y, w, h };
          const siblingRects = siblings.map((sib) => rectForBreakpoint(sib.layouts, bp));
          const items = [
            { i: row.id, ...candidate },
            ...siblings.map((sib) => ({ i: sib.id, ...rectForBreakpoint(sib.layouts, bp) })),
          ];
          if (hasLayoutOverlaps(items)) {
            return findNextFreePosition(siblingRects, w, h, cols);
          }
          return candidate;
        };
        nextLayouts = {
          lg: adjust("lg"),
          md: adjust("md"),
          sm: adjust("sm"),
        };
      }

      assertDesktopLayoutsValid([...siblings, { id: row.id, layouts: nextLayouts }]);
    }

    const nextHidden = patch.hidden ?? current.hidden;

    const updated = await tx.widgetInstance.update({
      where: { id: row.id },
      data: {
        size: nextSize,
        config: nextConfig as Prisma.InputJsonValue,
        appearance: nextAppearance as unknown as Prisma.InputJsonValue,
        layouts: nextLayouts as unknown as Prisma.InputJsonValue,
        hidden: nextHidden,
      },
    });

    let layoutVersion = row.desktop.layoutVersion;
    if (layoutChanged) {
      const bumped = await tx.desktop.update({
        where: { id: row.desktop.id },
        data: { layoutVersion: { increment: 1 } },
        select: { layoutVersion: true },
      });
      layoutVersion = bumped.layoutVersion;
    }

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: row.desktop.spaceId,
        action: "widget.updated",
        entityType: "WidgetInstance",
        entityId: updated.id,
        ip: meta.ip ?? null,
        metadata: {
          desktopId: row.desktop.id,
          fields: Object.keys(patch).sort(),
          ...(layoutChanged ? { layoutVersion } : {}),
        },
      },
    });

    return { widget: toWidgetInstanceDto(updated), layoutVersion };
  });
}

export async function resetWidgetInstance(
  db: PrismaClient,
  ctx: DesktopContext,
  rawWidgetId: unknown,
  meta: DesktopAuditMeta = {},
): Promise<WidgetInstanceDto> {
  const widgetId = requirePathWidgetId(rawWidgetId);

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const row = await tx.widgetInstance.findFirst({
      where: {
        id: widgetId,
        desktop: activeDesktopFilter(ctx.userId),
      },
      include: { desktop: { select: { id: true, spaceId: true } } },
    });
    if (!row) throw new NotFoundError(WIDGET_NOT_FOUND);

    const defaultConfig = getDefaultWidgetConfig(row.type);
    const updated = await tx.widgetInstance.update({
      where: { id: row.id },
      data: {
        config: defaultConfig as Prisma.InputJsonValue,
        appearance: DEFAULT_WIDGET_APPEARANCE as unknown as Prisma.InputJsonValue,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: row.desktop.spaceId,
        action: "widget.reset",
        entityType: "WidgetInstance",
        entityId: updated.id,
        ip: meta.ip ?? null,
        metadata: { desktopId: row.desktop.id, type: row.type },
      },
    });

    return toWidgetInstanceDto(updated);
  });
}

export async function deleteWidgetInstance(
  db: PrismaClient,
  ctx: DesktopContext,
  rawWidgetId: unknown,
  meta: DesktopAuditMeta = {},
): Promise<{ deletedId: string; desktopId: string; layoutVersion: number }> {
  const widgetId = requirePathWidgetId(rawWidgetId);

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const row = await tx.widgetInstance.findFirst({
      where: {
        id: widgetId,
        desktop: activeDesktopFilter(ctx.userId),
      },
      include: { desktop: { select: { id: true, spaceId: true } } },
    });
    if (!row) throw new NotFoundError(WIDGET_NOT_FOUND);

    await tx.widgetInstance.delete({ where: { id: row.id } });
    const updatedDesktop = await tx.desktop.update({
      where: { id: row.desktop.id },
      data: { layoutVersion: { increment: 1 } },
      select: { layoutVersion: true },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: row.desktop.spaceId,
        action: "widget.deleted",
        entityType: "WidgetInstance",
        entityId: row.id,
        ip: meta.ip ?? null,
        metadata: { desktopId: row.desktop.id, type: row.type },
      },
    });

    return {
      deletedId: row.id,
      desktopId: row.desktop.id,
      layoutVersion: updatedDesktop.layoutVersion,
    };
  });
}

export async function updateDesktopLayout(
  db: PrismaClient,
  ctx: DesktopContext,
  rawDesktopId: unknown,
  input: unknown,
  meta: DesktopAuditMeta = {},
): Promise<{ desktopId: string; layoutVersion: number; widgets: WidgetInstanceDto[] }> {
  const desktopId = requirePathDesktopId(rawDesktopId);
  const parsed = updateDesktopLayoutBodySchema.safeParse(input);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Diseño de escritorio no válido");
  }
  const { layoutVersion: expectedVersion, widgets: incoming } = parsed.data;

  const uniqueIds = new Set(incoming.map((w) => w.id));
  if (uniqueIds.size !== incoming.length) {
    throw new ValidationError("No se pueden repetir widgets en el diseño", {
      details: [{ path: ["widgets"], code: "custom", message: "Identificadores duplicados" }],
    });
  }

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const desktop = await tx.desktop.findFirst({
      where: { id: desktopId, ...activeDesktopFilter(ctx.userId) },
      include: { widgets: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    });
    if (!desktop) throw new NotFoundError(DESKTOP_NOT_FOUND);

    if (expectedVersion !== undefined && expectedVersion !== desktop.layoutVersion) {
      throw new ConflictError(
        "El diseño del escritorio cambió en otra sesión. Recarga para continuar",
        {
          details: { currentVersion: desktop.layoutVersion, expectedVersion },
        },
      );
    }

    const existingMap = new Map(desktop.widgets.map((w) => [w.id, toWidgetInstanceDto(w)]));
    const mergedEntries: { id: string; layouts: WidgetLayouts }[] = [];
    const validatedUpdates = new Map<string, WidgetLayouts>();

    for (const [idx, item] of incoming.entries()) {
      const current = existingMap.get(item.id);
      if (!current) {
        throw new NotFoundError(WIDGET_NOT_FOUND);
      }
      const validatedLayouts = validateWidgetLayoutsForDefinition(
        current.type,
        current.size,
        item.layouts,
        ["widgets", idx, "layouts"],
      );
      validatedUpdates.set(item.id, validatedLayouts);
    }

    for (const existing of existingMap.values()) {
      mergedEntries.push({
        id: existing.id,
        layouts: validatedUpdates.get(existing.id) ?? existing.layouts,
      });
    }

    // Solo exigimos ausencia de solapes entre widgets que comparten el escritorio (incluidos ocultos en edición).
    assertDesktopLayoutsValid(mergedEntries);

    for (const [id, layouts] of validatedUpdates.entries()) {
      await tx.widgetInstance.update({
        where: { id },
        data: { layouts: layouts as unknown as Prisma.InputJsonValue },
      });
    }

    const updatedDesktop = await tx.desktop.update({
      where: { id: desktop.id },
      data: { layoutVersion: { increment: 1 } },
      select: { layoutVersion: true },
    });

    const refreshed = await tx.widgetInstance.findMany({
      where: { desktopId: desktop.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: desktop.spaceId,
        action: "desktop.layout.updated",
        entityType: "Desktop",
        entityId: desktop.id,
        ip: meta.ip ?? null,
        metadata: {
          updatedWidgets: validatedUpdates.size,
          layoutVersion: updatedDesktop.layoutVersion,
        },
      },
    });

    return {
      desktopId: desktop.id,
      layoutVersion: updatedDesktop.layoutVersion,
      widgets: refreshed.map(toWidgetInstanceDto),
    };
  });
}
