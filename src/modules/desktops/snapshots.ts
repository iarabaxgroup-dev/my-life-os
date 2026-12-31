import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/core/errors";
import { isCleanDisplayText } from "@/core/validation/text";
import {
  DEFAULT_DESKTOP_BACKGROUND,
  desktopBackgroundSchema,
  normalizeDesktopBackground,
  type DesktopBackground,
} from "./background";
import type { DesktopAuditMeta, DesktopContext, DesktopDto } from "./service";

const snapshotDesktopNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine(isCleanDisplayText, "Nombre de escritorio no válido");

const snapshotDesktopIconSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9-]+$/i, "Icono no válido");
import {
  validateWidgetInstanceInput,
  widgetLayoutsSchema,
  type WidgetInstanceDto,
  type WidgetLayouts,
} from "@/modules/widgets";

export const MAX_DESKTOP_SNAPSHOTS = 20;

export const SNAPSHOT_REASONS = ["manual", "pre_restore", "pre_delete", "auto"] as const;
export type DesktopSnapshotReason = (typeof SNAPSHOT_REASONS)[number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_FOUND_MESSAGE = "Escritorio no encontrado";
const SNAPSHOT_NOT_FOUND_MESSAGE = "Instantánea no encontrada";

export const createDesktopSnapshotSchema = z
  .strictObject({
    reason: z.enum(["manual", "auto"]).optional(),
    label: z
      .string()
      .trim()
      .min(1, "La etiqueta no puede estar vacía")
      .max(80, "La etiqueta no puede superar 80 caracteres")
      .refine(isCleanDisplayText, "La etiqueta contiene caracteres no permitidos")
      .optional(),
  })
  .optional();

const snapshotWidgetSchema = z.strictObject({
  type: z.string().min(1).max(64),
  size: z.enum(["S", "M", "L", "XL"]),
  layouts: widgetLayoutsSchema,
  config: z.record(z.string(), z.unknown()),
  appearance: z.record(z.string(), z.unknown()),
  hidden: z.boolean(),
});

export const desktopSnapshotDataSchema = z.strictObject({
  version: z.literal(1),
  label: z.string().max(80).nullable(),
  desktop: z.strictObject({
    name: snapshotDesktopNameSchema,
    icon: snapshotDesktopIconSchema.nullable(),
    background: desktopBackgroundSchema,
  }),
  widgets: z.array(snapshotWidgetSchema).max(64),
});

export type DesktopSnapshotData = z.infer<typeof desktopSnapshotDataSchema>;

export interface DesktopSnapshotSummaryDto {
  id: string;
  desktopId: string;
  reason: DesktopSnapshotReason;
  label: string | null;
  desktopName: string;
  widgetCount: number;
  createdAt: string;
}

export interface RestoreDesktopSnapshotResult {
  desktop: DesktopDto;
  widgets: WidgetInstanceDto[];
  layoutVersion: number;
  preRestoreSnapshotId: string;
}

export function getSnapshotReasonLabel(reason: DesktopSnapshotReason): string {
  switch (reason) {
    case "manual":
      return "Manual";
    case "pre_restore":
      return "Antes de restaurar";
    case "pre_delete":
      return "Antes de eliminar";
    case "auto":
      return "Automática";
  }
}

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

function toSummaryDto(row: {
  id: string;
  desktopId: string;
  reason: string;
  data: Prisma.JsonValue;
  createdAt: Date;
}): DesktopSnapshotSummaryDto {
  const parsed = desktopSnapshotDataSchema.safeParse(row.data);
  const reason: DesktopSnapshotReason = SNAPSHOT_REASONS.includes(
    row.reason as DesktopSnapshotReason,
  )
    ? (row.reason as DesktopSnapshotReason)
    : "manual";
  return {
    id: row.id,
    desktopId: row.desktopId,
    reason,
    label: parsed.success ? parsed.data.label : null,
    desktopName: parsed.success ? parsed.data.desktop.name : "Escritorio",
    widgetCount: parsed.success ? parsed.data.widgets.length : 0,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Captura una instantánea exacta del escritorio y sus widgets dentro de una transacción,
 * podando automáticamente las más antiguas para conservar como máximo 20 (F2-09).
 */
export async function captureDesktopSnapshotTx(
  tx: Prisma.TransactionClient,
  desktopId: string,
  reason: DesktopSnapshotReason,
  label: string | null = null,
): Promise<DesktopSnapshotSummaryDto> {
  const desktop = await tx.desktop.findUnique({ where: { id: desktopId } });
  if (!desktop) throw new NotFoundError(NOT_FOUND_MESSAGE);

  const widgets = await tx.widgetInstance.findMany({
    where: { desktopId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const payload: DesktopSnapshotData = {
    version: 1,
    label,
    desktop: {
      name: desktop.name,
      icon: desktop.icon,
      background: normalizeDesktopBackground(desktop.background),
    },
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

  const created = await tx.desktopSnapshot.create({
    data: {
      desktopId,
      reason,
      data: payload as unknown as Prisma.InputJsonValue,
    },
  });

  const overflow = await tx.desktopSnapshot.findMany({
    where: { desktopId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: MAX_DESKTOP_SNAPSHOTS,
    select: { id: true },
  });
  if (overflow.length > 0) {
    await tx.desktopSnapshot.deleteMany({
      where: { id: { in: overflow.map((o) => o.id) } },
    });
  }

  return toSummaryDto(created);
}

/** Lista las instantáneas de un escritorio (más recientes primero, D-022). */
export async function listDesktopSnapshots(
  db: PrismaClient,
  ctx: DesktopContext,
  rawDesktopId: unknown,
): Promise<{ snapshots: DesktopSnapshotSummaryDto[] }> {
  const desktopId = requireUuid(rawDesktopId, NOT_FOUND_MESSAGE);
  const desktop = await db.desktop.findFirst({
    where: { id: desktopId, ...activeDesktopWhere(ctx.userId) },
    select: { id: true },
  });
  if (!desktop) throw new NotFoundError(NOT_FOUND_MESSAGE);

  const rows = await db.desktopSnapshot.findMany({
    where: { desktopId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_DESKTOP_SNAPSHOTS,
  });
  return { snapshots: rows.map(toSummaryDto) };
}

/** Crea una instantánea manual (o automática) de un escritorio y la audita (D-022). */
export async function createDesktopSnapshot(
  db: PrismaClient,
  ctx: DesktopContext,
  rawDesktopId: unknown,
  rawInput: unknown,
  meta: DesktopAuditMeta = {},
): Promise<{ snapshot: DesktopSnapshotSummaryDto }> {
  const desktopId = requireUuid(rawDesktopId, NOT_FOUND_MESSAGE);
  const parsed = createDesktopSnapshotSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de instantánea no válidos");
  }
  const reason: DesktopSnapshotReason = parsed.data?.reason ?? "manual";
  const label = parsed.data?.label ?? null;

  const snapshot = await db.$transaction(async (tx) => {
    const desktop = await tx.desktop.findFirst({
      where: { id: desktopId, ...activeDesktopWhere(ctx.userId) },
      select: { id: true, spaceId: true },
    });
    if (!desktop) throw new NotFoundError(NOT_FOUND_MESSAGE);

    const created = await captureDesktopSnapshotTx(tx, desktop.id, reason, label);
    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: desktop.spaceId,
        action: "desktop.snapshot.created",
        entityType: "DesktopSnapshot",
        entityId: created.id,
        ip: meta.ip ?? null,
        metadata: { desktopId: desktop.id, reason, widgetCount: created.widgetCount },
      },
    });
    return created;
  });

  return { snapshot };
}

async function resolveRestorableBackground(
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

/**
 * Restaura exactamente el estado guardado en una instantánea, creando antes una
 * instantánea `pre_restore` e incrementando `layoutVersion` (D-022).
 */
export async function restoreDesktopSnapshot(
  db: PrismaClient,
  ctx: DesktopContext,
  rawDesktopId: unknown,
  rawSnapshotId: unknown,
  meta: DesktopAuditMeta = {},
): Promise<RestoreDesktopSnapshotResult> {
  const desktopId = requireUuid(rawDesktopId, NOT_FOUND_MESSAGE);
  const snapshotId = requireUuid(rawSnapshotId, SNAPSHOT_NOT_FOUND_MESSAGE);

  return db.$transaction(async (tx) => {
    const desktop = await tx.desktop.findFirst({
      where: { id: desktopId, ...activeDesktopWhere(ctx.userId) },
    });
    if (!desktop) throw new NotFoundError(NOT_FOUND_MESSAGE);

    const snapshot = await tx.desktopSnapshot.findFirst({
      where: { id: snapshotId, desktopId: desktop.id },
    });
    if (!snapshot) throw new NotFoundError(SNAPSHOT_NOT_FOUND_MESSAGE);

    const parsed = desktopSnapshotDataSchema.safeParse(snapshot.data);
    if (!parsed.success) {
      throw new ValidationError("La instantánea guardada tiene un formato no válido");
    }
    const targetData = parsed.data;

    // Validar cada widget contra el registro actual antes de mutar
    const validatedWidgets = targetData.widgets.map((w) => {
      const checked = validateWidgetInstanceInput({
        type: w.type,
        size: w.size,
        config: w.config,
        appearance: w.appearance,
        hidden: w.hidden,
      });
      return {
        ...checked,
        layouts: w.layouts as WidgetLayouts,
      };
    });

    // Crear instantánea previa de seguridad antes de restaurar
    const preRestore = await captureDesktopSnapshotTx(tx, desktop.id, "pre_restore");

    const background = await resolveRestorableBackground(
      tx,
      desktop.spaceId,
      targetData.desktop.background,
    );

    const updatedDesktop = await tx.desktop.update({
      where: { id: desktop.id },
      data: {
        name: targetData.desktop.name,
        icon: targetData.desktop.icon,
        background: background as unknown as Prisma.InputJsonValue,
        layoutVersion: { increment: 1 },
      },
    });

    await tx.widgetInstance.deleteMany({ where: { desktopId: desktop.id } });

    const restoredWidgets: WidgetInstanceDto[] = [];
    for (const w of validatedWidgets) {
      const created = await tx.widgetInstance.create({
        data: {
          desktopId: desktop.id,
          type: w.type,
          size: w.size,
          layouts: w.layouts as unknown as Prisma.InputJsonValue,
          config: w.config as Prisma.InputJsonValue,
          appearance: w.appearance as unknown as Prisma.InputJsonValue,
          hidden: w.hidden,
        },
      });
      restoredWidgets.push({
        id: created.id,
        desktopId: created.desktopId,
        type: created.type,
        size: created.size as WidgetInstanceDto["size"],
        layouts: widgetLayoutsSchema.parse(created.layouts),
        config: created.config as Record<string, unknown>,
        appearance: created.appearance as unknown as WidgetInstanceDto["appearance"],
        hidden: created.hidden,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      });
    }

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: desktop.spaceId,
        action: "desktop.snapshot.restored",
        entityType: "Desktop",
        entityId: desktop.id,
        ip: meta.ip ?? null,
        metadata: {
          snapshotId: snapshot.id,
          preRestoreSnapshotId: preRestore.id,
          layoutVersion: updatedDesktop.layoutVersion,
          widgetCount: restoredWidgets.length,
        },
      },
    });

    return {
      desktop: {
        id: updatedDesktop.id,
        spaceId: updatedDesktop.spaceId,
        userId: updatedDesktop.userId,
        name: updatedDesktop.name,
        icon: updatedDesktop.icon,
        position: updatedDesktop.position,
        isDefault: updatedDesktop.isDefault,
        background: normalizeDesktopBackground(updatedDesktop.background),
        layoutVersion: updatedDesktop.layoutVersion,
        createdAt: updatedDesktop.createdAt.toISOString(),
        updatedAt: updatedDesktop.updatedAt.toISOString(),
      },
      widgets: restoredWidgets,
      layoutVersion: updatedDesktop.layoutVersion,
      preRestoreSnapshotId: preRestore.id,
    };
  });
}
