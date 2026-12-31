import { resolveTemplateForNewDesktopTx } from "./templates";
import { captureDesktopSnapshotTx } from "./snapshots";
import {
  DEFAULT_DESKTOP_BACKGROUND,
  normalizeDesktopBackground,
  type DesktopBackground,
} from "./background";
// Solo servidor (F2-02). Modelo y servicio de escritorios (DSK-1..DSK-3, D-013, D-022).
import type { Desktop, Prisma, PrismaClient } from "@prisma/client";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors";
import { DEFAULT_MAX_DESKTOPS } from "@/server/preferences/preferences";
import { buildStarterWidgets } from "@/modules/widgets/layout";
import { toWidgetInstanceDto, type WidgetInstanceDto } from "@/modules/widgets/service";
import {
  DEFAULT_DESKTOPS,
  buildDuplicateName,
  parseCreateDesktop,
  desktopIdSchema,
  parseReorderDesktops,
  parseUpdateDesktop,
} from "./schema";

type Db = PrismaClient | Prisma.TransactionClient;

export interface DesktopContext {
  userId: string;
}

export interface DesktopAuditMeta {
  ip?: string | null;
}

export interface DesktopDto {
  id: string;
  spaceId: string;
  name: string;
  icon: string | null;
  position: number;
  isDefault: boolean;
  background: DesktopBackground;
  layoutVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface DesktopListResult {
  desktops: DesktopDto[];
  count: number;
  maxDesktops: number;
}

const DESKTOP_NOT_FOUND = "Escritorio no encontrado";

/** D-022: id de ruta que no es UUID responde 404 indistinguible, nunca 400. */
function requirePathDesktopId(rawId: unknown): string {
  const r = desktopIdSchema.safeParse(rawId);
  if (!r.success) throw new NotFoundError(DESKTOP_NOT_FOUND);
  return r.data;
}

/** CR77-3: exige además Space activo y membresía del usuario. */
function activeDesktopWhere(userId: string): Prisma.DesktopWhereInput {
  return {
    userId,
    deletedAt: null,
    space: { deletedAt: null, members: { some: { userId } } },
  };
}

export function toDesktopDto(row: Desktop): DesktopDto {
  return {
    id: row.id,
    spaceId: row.spaceId,
    name: row.name,
    icon: row.icon,
    position: row.position,
    isDefault: row.isDefault,
    background: normalizeDesktopBackground(row.background),
    layoutVersion: row.layoutVersion,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Serializa mutaciones de escritorios y cambios de `maxDesktops` por usuario dentro
 * de una transacción para impedir carreras sobre el límite (DSK-3) y el orden.
 */
export async function lockUserDesktops(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`desktops:${userId}`}))`;
}

async function resolvePersonalSpaceId(tx: Db, userId: string): Promise<string> {
  const space = await tx.space.findFirst({
    where: {
      ownerId: userId,
      type: "personal",
      deletedAt: null,
      members: { some: { userId } },
    },
    select: { id: true },
  });
  if (!space) throw new NotFoundError("Espacio personal no encontrado");
  return space.id;
}

async function resolveMaxDesktops(tx: Db, userId: string): Promise<number> {
  const pref = await tx.userPreference.findUnique({
    where: { userId },
    select: { maxDesktops: true },
  });
  return pref?.maxDesktops ?? DEFAULT_MAX_DESKTOPS;
}

async function setStartDesktopPreference(
  tx: Prisma.TransactionClient,
  userId: string,
  desktopId: string | null,
): Promise<void> {
  await tx.userPreference.upsert({
    where: { userId },
    create: { userId, startDesktopId: desktopId },
    update: { startDesktopId: desktopId },
  });
}

/**
 * DSK-1: crea los 3 escritorios por defecto (General, Organización, Personal)
 * en la misma transacción que el registro del usuario.
 */
export async function createDefaultDesktops(
  tx: Prisma.TransactionClient,
  params: { userId: string; spaceId: string },
): Promise<DesktopDto[]> {
  const created: Desktop[] = [];
  for (const [i, spec] of DEFAULT_DESKTOPS.entries()) {
    const row = await tx.desktop.create({
      data: {
        spaceId: params.spaceId,
        userId: params.userId,
        name: spec.name,
        icon: spec.icon,
        position: i,
        isDefault: spec.isDefault,
      },
    });
    created.push(row);
  }
  const defaultDesktop = created.find((d) => d.isDefault) ?? created[0] ?? null;
  if (defaultDesktop) {
    const starterWidgets = buildStarterWidgets();
    for (const widget of starterWidgets) {
      await tx.widgetInstance.create({
        data: {
          desktopId: defaultDesktop.id,
          type: widget.type,
          size: widget.size,
          layouts: widget.layouts as unknown as Prisma.InputJsonValue,
          config: widget.config as Prisma.InputJsonValue,
          appearance: widget.appearance as unknown as Prisma.InputJsonValue,
          hidden: widget.hidden,
        },
      });
    }
    await setStartDesktopPreference(tx, params.userId, defaultDesktop.id);
  }
  return created.map(toDesktopDto);
}

export async function listDesktops(
  db: PrismaClient,
  ctx: DesktopContext,
): Promise<DesktopListResult> {
  const [rows, maxDesktops] = await Promise.all([
    db.desktop.findMany({
      where: activeDesktopWhere(ctx.userId),
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
    resolveMaxDesktops(db, ctx.userId),
  ]);
  return {
    desktops: rows.map(toDesktopDto),
    count: rows.length,
    maxDesktops,
  };
}

export async function getDesktop(
  db: PrismaClient,
  ctx: DesktopContext,
  rawId: unknown,
): Promise<DesktopDto> {
  const id = requirePathDesktopId(rawId);
  const row = await db.desktop.findFirst({
    where: { id, ...activeDesktopWhere(ctx.userId) },
  });
  if (!row) throw new NotFoundError(DESKTOP_NOT_FOUND);
  return toDesktopDto(row);
}

/**
 * Valida que el `fileId` de un fondo de imagen pertenezca al mismo Space activo del escritorio
 * (D-022: ajeno, borrado o inexistente → 404 indistinguible) y sea una imagen válida (400).
 */
export async function assertBackgroundFileAccessible(
  tx: Prisma.TransactionClient,
  spaceId: string,
  background: DesktopBackground | undefined,
): Promise<void> {
  if (!background || background.kind !== "image") return;
  const file = await tx.fileObject.findFirst({
    where: {
      id: background.fileId,
      spaceId,
      deletedAt: null,
    },
    select: { id: true, mimeType: true },
  });
  if (!file) {
    throw new NotFoundError(DESKTOP_NOT_FOUND);
  }
  if (!file.mimeType.startsWith("image/")) {
    throw new ValidationError("El archivo seleccionado debe ser una imagen válida", {
      details: [
        {
          path: ["background", "fileId"],
          code: "custom",
          message: "El archivo seleccionado no es una imagen",
        },
      ],
    });
  }
}

export async function createDesktop(
  db: PrismaClient,
  ctx: DesktopContext,
  input: unknown,
  meta: DesktopAuditMeta = {},
): Promise<DesktopDto> {
  const data = parseCreateDesktop(input);
  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const [activeCount, maxDesktops, spaceId] = await Promise.all([
      tx.desktop.count({ where: activeDesktopWhere(ctx.userId) }),
      resolveMaxDesktops(tx, ctx.userId),
      resolvePersonalSpaceId(tx, ctx.userId),
    ]);

    if (activeCount >= maxDesktops) {
      throw new ConflictError(`Has alcanzado el límite de ${maxDesktops} escritorios`, {
        details: { count: activeCount, maxDesktops },
      });
    }

    await assertBackgroundFileAccessible(tx, spaceId, data.background);

    const tplPayload = data.templateId
      ? await resolveTemplateForNewDesktopTx(tx, ctx.userId, spaceId, data.templateId)
      : null;

    const markDefault = data.isDefault === true || activeCount === 0;
    if (markDefault) {
      await tx.desktop.updateMany({
        where: { userId: ctx.userId, deletedAt: null, isDefault: true },
        data: { isDefault: false },
      });
    }

    const created = await tx.desktop.create({
      data: {
        spaceId,
        userId: ctx.userId,
        name: data.name,
        icon: data.icon ?? null,
        position: activeCount,
        isDefault: markDefault,
        background: (data.background ??
          tplPayload?.background ??
          DEFAULT_DESKTOP_BACKGROUND) as unknown as Prisma.InputJsonValue,
      },
    });

    if (tplPayload && tplPayload.widgets.length > 0) {
      for (const w of tplPayload.widgets) {
        await tx.widgetInstance.create({
          data: {
            desktopId: created.id,
            type: w.type,
            size: w.size,
            layouts: w.layouts as unknown as Prisma.InputJsonValue,
            config: w.config as unknown as Prisma.InputJsonValue,
            appearance: w.appearance as unknown as Prisma.InputJsonValue,
            hidden: w.hidden,
          },
        });
      }
    }

    if (markDefault) {
      await setStartDesktopPreference(tx, ctx.userId, created.id);
    }

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "desktop.created",
        entityType: "Desktop",
        entityId: created.id,
        ip: meta.ip ?? null,
        metadata: { position: created.position, isDefault: created.isDefault },
      },
    });

    return toDesktopDto(created);
  });
}

export async function updateDesktop(
  db: PrismaClient,
  ctx: DesktopContext,
  rawId: unknown,
  input: unknown,
  meta: DesktopAuditMeta = {},
): Promise<DesktopDto> {
  const id = requirePathDesktopId(rawId);
  const patch = parseUpdateDesktop(input);

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const existing = await tx.desktop.findFirst({
      where: { id, ...activeDesktopWhere(ctx.userId) },
    });
    if (!existing) throw new NotFoundError(DESKTOP_NOT_FOUND);

    await assertBackgroundFileAccessible(tx, existing.spaceId, patch.background);

    if (patch.isDefault === false && existing.isDefault) {
      throw new ValidationError(
        "Debe haber siempre un escritorio de inicio. Marca otro escritorio como inicio",
      );
    }

    if (patch.isDefault === true && !existing.isDefault) {
      await tx.desktop.updateMany({
        where: { userId: ctx.userId, deletedAt: null, isDefault: true },
        data: { isDefault: false },
      });
    }

    const updated = await tx.desktop.update({
      where: { id: existing.id },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
        ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
        ...(patch.background !== undefined
          ? { background: patch.background as unknown as Prisma.InputJsonValue }
          : {}),
      },
    });

    if (patch.isDefault === true) {
      await setStartDesktopPreference(tx, ctx.userId, updated.id);
    }

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: existing.spaceId,
        action: patch.isDefault === true ? "desktop.default_changed" : "desktop.updated",
        entityType: "Desktop",
        entityId: updated.id,
        ip: meta.ip ?? null,
        metadata: { fields: Object.keys(patch).sort() },
      },
    });

    return toDesktopDto(updated);
  });
}

export async function deleteDesktop(
  db: PrismaClient,
  ctx: DesktopContext,
  rawId: unknown,
  meta: DesktopAuditMeta = {},
): Promise<{ deletedId: string; promotedDefaultId: string | null }> {
  const id = requirePathDesktopId(rawId);

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const active = await tx.desktop.findMany({
      where: activeDesktopWhere(ctx.userId),
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    const target = active.find((d) => d.id === id);
    if (!target) throw new NotFoundError(DESKTOP_NOT_FOUND);

    if (active.length <= 1) {
      throw new ConflictError("No puedes eliminar tu último escritorio");
    }

    await captureDesktopSnapshotTx(tx, target.id, "pre_delete");

    const now = new Date();
    await tx.desktop.update({
      where: { id: target.id },
      data: { deletedAt: now, isDefault: false },
    });

    const remaining = active.filter((d) => d.id !== target.id);
    let promotedDefaultId: string | null = null;
    if (target.isDefault && remaining[0]) {
      promotedDefaultId = remaining[0].id;
      await tx.desktop.update({
        where: { id: promotedDefaultId },
        data: { isDefault: true },
      });
      await setStartDesktopPreference(tx, ctx.userId, promotedDefaultId);
    }

    for (const [i, row] of remaining.entries()) {
      if (row.position !== i) {
        await tx.desktop.update({ where: { id: row.id }, data: { position: i } });
      }
    }

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: target.spaceId,
        action: "desktop.deleted",
        entityType: "Desktop",
        entityId: target.id,
        ip: meta.ip ?? null,
        metadata: { promotedDefaultId },
      },
    });

    return { deletedId: target.id, promotedDefaultId };
  });
}

export async function duplicateDesktop(
  db: PrismaClient,
  ctx: DesktopContext,
  rawId: unknown,
  meta: DesktopAuditMeta = {},
): Promise<DesktopDto> {
  const id = requirePathDesktopId(rawId);

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const source = await tx.desktop.findFirst({
      where: { id, ...activeDesktopWhere(ctx.userId) },
      include: { widgets: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    });
    if (!source) throw new NotFoundError(DESKTOP_NOT_FOUND);

    const [activeCount, maxDesktops] = await Promise.all([
      tx.desktop.count({ where: activeDesktopWhere(ctx.userId) }),
      resolveMaxDesktops(tx, ctx.userId),
    ]);

    if (activeCount >= maxDesktops) {
      throw new ConflictError(`Has alcanzado el límite de ${maxDesktops} escritorios`, {
        details: { count: activeCount, maxDesktops },
      });
    }

    const duplicated = await tx.desktop.create({
      data: {
        spaceId: source.spaceId,
        userId: ctx.userId,
        name: buildDuplicateName(source.name),
        icon: source.icon,
        position: activeCount,
        isDefault: false,
        background: source.background as Prisma.InputJsonValue,
      },
    });

    for (const widget of source.widgets) {
      await tx.widgetInstance.create({
        data: {
          desktopId: duplicated.id,
          type: widget.type,
          size: widget.size,
          layouts: widget.layouts as Prisma.InputJsonValue,
          config: widget.config as Prisma.InputJsonValue,
          appearance: widget.appearance as Prisma.InputJsonValue,
          hidden: widget.hidden,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: source.spaceId,
        action: "desktop.duplicated",
        entityType: "Desktop",
        entityId: duplicated.id,
        ip: meta.ip ?? null,
        metadata: { sourceDesktopId: source.id, position: duplicated.position },
      },
    });

    return toDesktopDto(duplicated);
  });
}

export async function reorderDesktops(
  db: PrismaClient,
  ctx: DesktopContext,
  input: unknown,
  meta: DesktopAuditMeta = {},
): Promise<DesktopDto[]> {
  const { ids } = parseReorderDesktops(input);

  return db.$transaction(async (tx) => {
    await lockUserDesktops(tx, ctx.userId);
    const active = await tx.desktop.findMany({
      where: activeDesktopWhere(ctx.userId),
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    const activeById = new Map(active.map((d) => [d.id, d]));

    // D-022: cualquier id inexistente o ajeno devuelve 404.
    for (const id of ids) {
      if (!activeById.has(id)) {
        throw new NotFoundError(DESKTOP_NOT_FOUND);
      }
    }

    if (ids.length !== active.length) {
      throw new ValidationError("Debes incluir todos tus escritorios activos al reordenar");
    }

    const updated: Desktop[] = [];
    for (const [i, id] of ids.entries()) {
      const row = await tx.desktop.update({
        where: { id },
        data: { position: i },
      });
      updated.push(row);
    }

    const spaceId = active[0]?.spaceId ?? null;
    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "desktop.reordered",
        entityType: "Desktop",
        entityId: updated[0]?.id ?? null,
        ip: meta.ip ?? null,
        metadata: { count: updated.length },
      },
    });

    return updated.map(toDesktopDto);
  });
}

export interface DesktopWithWidgetsDto {
  desktop: DesktopDto;
  widgets: WidgetInstanceDto[];
}

/**
 * Carga el escritorio de inicio del usuario con sus instancias de widgets para `/inicio`.
 * Devuelve `null` si la cuenta no tiene escritorios activos (p. ej. cuentas sembradas sin registro).
 */
export async function getStartDesktopWithWidgets(
  db: PrismaClient,
  ctx: DesktopContext,
): Promise<DesktopWithWidgetsDto | null> {
  const pref = await db.userPreference.findUnique({
    where: { userId: ctx.userId },
    select: { startDesktopId: true },
  });

  let row = pref?.startDesktopId
    ? await db.desktop.findFirst({
        where: { id: pref.startDesktopId, ...activeDesktopFilterForUser(ctx.userId) },
        include: { widgets: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
      })
    : null;

  if (!row) {
    row = await db.desktop.findFirst({
      where: { ...activeDesktopFilterForUser(ctx.userId), isDefault: true },
      include: { widgets: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    });
  }

  if (!row) {
    row = await db.desktop.findFirst({
      where: activeDesktopFilterForUser(ctx.userId),
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      include: { widgets: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    });
  }

  if (!row) return null;
  return {
    desktop: toDesktopDto(row),
    widgets: row.widgets.map(toWidgetInstanceDto),
  };
}

export interface DesktopWorkspaceData {
  desktops: DesktopWithWidgetsDto[];
  initialDesktopId: string;
}

/**
 * Carga todos los escritorios activos del usuario con sus widgets y determina cuál abrir
 * inicialmente en `/inicio` (F2-07). Devuelve `null` si no hay escritorios activos.
 */
export async function listDesktopsWithWidgets(
  db: PrismaClient,
  ctx: DesktopContext,
): Promise<DesktopWorkspaceData | null> {
  const [pref, rows] = await Promise.all([
    db.userPreference.findUnique({
      where: { userId: ctx.userId },
      select: { startDesktopId: true },
    }),
    db.desktop.findMany({
      where: activeDesktopFilterForUser(ctx.userId),
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      include: { widgets: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    }),
  ]);

  if (rows.length === 0) return null;

  const desktops: DesktopWithWidgetsDto[] = rows.map((row) => ({
    desktop: toDesktopDto(row),
    widgets: row.widgets.map(toWidgetInstanceDto),
  }));

  const preferred = pref?.startDesktopId
    ? desktops.find((d) => d.desktop.id === pref.startDesktopId)
    : undefined;
  const fallbackDefault = desktops.find((d) => d.desktop.isDefault);
  const initialDesktopId =
    preferred?.desktop.id ?? fallbackDefault?.desktop.id ?? desktops[0]!.desktop.id;

  return { desktops, initialDesktopId };
}

function activeDesktopFilterForUser(userId: string): Prisma.DesktopWhereInput {
  return activeDesktopWhere(userId);
}
