import type { Prisma, PrismaClient, Reminder } from "@prisma/client";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  createReminderSchema,
  listRemindersQuerySchema,
  reminderIdParamSchema,
  updateReminderSchema,
  type ReminderDto,
  type ReminderEntityType,
} from "./schema";

export interface ReminderActor {
  userId: string;
}

export interface AuditMeta {
  ip?: string | null;
}

async function resolvePersonalSpaceId(
  db: PrismaClient | Prisma.TransactionClient,
  userId: string,
): Promise<string> {
  const space = await db.space.findFirst({
    where: {
      ownerId: userId,
      type: "personal",
      deletedAt: null,
      members: { some: { userId } },
    },
    select: { id: true },
  });
  if (!space) {
    throw new NotFoundError("Espacio personal no encontrado");
  }
  return space.id;
}

function toReminderDto(row: Reminder): ReminderDto {
  return {
    id: row.id,
    spaceId: row.spaceId,
    entityType: row.entityType as ReminderEntityType,
    entityId: row.entityId,
    title: row.title,
    remindAt: row.remindAt.toISOString(),
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseRemindAt(raw: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T00:00:00.000Z`);
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) {
    return new Date(`${raw}:00.000Z`);
  }
  return new Date(raw);
}

/**
 * Verifica consistencia de `(entityType, entityId)` y pertenencia al `spaceId` (D-022 -> 404).
 */
async function assertEntityBelongsToSpace(
  db: PrismaClient | Prisma.TransactionClient,
  spaceId: string,
  entityType: ReminderEntityType,
  entityId: string | null,
): Promise<void> {
  if (entityType === "custom") {
    if (entityId !== null) {
      throw new ValidationError("Un recordatorio personalizado no puede tener entityId");
    }
    return;
  }

  if (entityType === "task") {
    if (!entityId) {
      throw new ValidationError("Un recordatorio de tarea requiere entityId");
    }
    const task = await db.task.findFirst({
      where: { id: entityId, spaceId, deletedAt: null },
      select: { id: true },
    });
    if (!task) {
      throw new NotFoundError("Tarea no encontrada");
    }
  }

  if (entityType === "event" && entityId) {
    const event = await db.calendarEvent.findFirst({
      where: { id: entityId, spaceId, deletedAt: null },
      select: { id: true },
    });
    if (!event) {
      throw new NotFoundError("Evento no encontrado");
    }
  }
}

export async function listReminders(
  db: PrismaClient,
  actor: ReminderActor,
  rawQuery?: Record<string, string | undefined>,
): Promise<{ reminders: ReminderDto[] }> {
  const spaceId = await resolvePersonalSpaceId(db, actor.userId);

  const cleaned = Object.fromEntries(
    Object.entries(rawQuery ?? {}).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== "",
    ),
  );

  const parsed = listRemindersQuerySchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new ValidationError("Parámetros de búsqueda de recordatorios no válidos", {
      details: parsed.error.issues,
    });
  }

  const q = parsed.data;
  const where: Prisma.ReminderWhereInput = {
    spaceId,
    deletedAt: null,
  };

  if (q.status === "pending") {
    where.sentAt = null;
  } else if (q.status === "sent") {
    where.sentAt = { not: null };
  }
  if (q.entityType) where.entityType = q.entityType;
  if (q.entityId) where.entityId = q.entityId;

  const rows = await db.reminder.findMany({
    where,
    orderBy: [{ remindAt: "asc" }, { createdAt: "desc" }],
  });

  return { reminders: rows.map(toReminderDto) };
}

export async function getReminderById(
  db: PrismaClient,
  actor: ReminderActor,
  rawId: string,
): Promise<{ reminder: ReminderDto }> {
  const idRes = reminderIdParamSchema.safeParse(rawId);
  if (!idRes.success) {
    throw new NotFoundError("Recordatorio no encontrado");
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const row = await db.reminder.findFirst({
    where: { id: idRes.data, spaceId, deletedAt: null },
  });
  if (!row) {
    throw new NotFoundError("Recordatorio no encontrado");
  }

  return { reminder: toReminderDto(row) };
}

export async function createReminder(
  db: PrismaClient,
  actor: ReminderActor,
  rawInput: unknown,
  meta: AuditMeta = {},
): Promise<{ reminder: ReminderDto }> {
  const parsed = createReminderSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError("Datos de recordatorio no válidos", {
      details: parsed.error.issues,
    });
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const input = parsed.data;
  const entityId = input.entityId ?? null;
  const remindAt = parseRemindAt(input.remindAt);

  const created = await db.$transaction(async (tx) => {
    await assertEntityBelongsToSpace(tx, spaceId, input.entityType, entityId);

    const row = await tx.reminder.create({
      data: {
        spaceId,
        entityType: input.entityType,
        entityId,
        title: input.title,
        remindAt,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "reminder.created",
        entityType: "Reminder",
        entityId: row.id,
        metadata: {
          title: row.title,
          linkedEntityType: row.entityType,
          linkedEntityId: row.entityId,
          remindAt: row.remindAt.toISOString(),
        },
        ip: meta.ip ?? null,
      },
    });

    return row;
  });

  return { reminder: toReminderDto(created) };
}

export async function updateReminder(
  db: PrismaClient,
  actor: ReminderActor,
  rawId: string,
  rawInput: unknown,
  meta: AuditMeta = {},
  now: Date = new Date(),
): Promise<{ reminder: ReminderDto }> {
  const idRes = reminderIdParamSchema.safeParse(rawId);
  if (!idRes.success) {
    throw new NotFoundError("Recordatorio no encontrado");
  }

  const parsed = updateReminderSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError("Datos de recordatorio no válidos", {
      details: parsed.error.issues,
    });
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const input = parsed.data;

  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.reminder.findFirst({
      where: { id: idRes.data, spaceId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundError("Recordatorio no encontrado");
    }

    const nextEntityType = (input.entityType ?? existing.entityType) as ReminderEntityType;
    const nextEntityId =
      input.entityId !== undefined
        ? input.entityId
        : nextEntityType === "custom"
          ? null
          : existing.entityId;

    await assertEntityBelongsToSpace(tx, spaceId, nextEntityType, nextEntityId);

    const data: Prisma.ReminderUncheckedUpdateInput = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.entityType !== undefined || input.entityId !== undefined) {
      data.entityType = nextEntityType;
      data.entityId = nextEntityId;
    }
    if (input.remindAt !== undefined) {
      const nextRemindAt = parseRemindAt(input.remindAt);
      data.remindAt = nextRemindAt;
      if (existing.sentAt !== null && nextRemindAt.getTime() > now.getTime()) {
        data.sentAt = null;
      }
    }

    const row = await tx.reminder.update({
      where: { id: existing.id },
      data,
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "reminder.updated",
        entityType: "Reminder",
        entityId: row.id,
        metadata: {
          title: row.title,
          linkedEntityType: row.entityType,
          remindAt: row.remindAt.toISOString(),
        },
        ip: meta.ip ?? null,
      },
    });

    return row;
  });

  return { reminder: toReminderDto(updated) };
}

export async function deleteReminder(
  db: PrismaClient,
  actor: ReminderActor,
  rawId: string,
  meta: AuditMeta = {},
): Promise<{ deleted: { id: string } }> {
  const idRes = reminderIdParamSchema.safeParse(rawId);
  if (!idRes.success) {
    throw new NotFoundError("Recordatorio no encontrado");
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);

  await db.$transaction(async (tx) => {
    const existing = await tx.reminder.findFirst({
      where: { id: idRes.data, spaceId, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!existing) {
      throw new NotFoundError("Recordatorio no encontrado");
    }

    await tx.reminder.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "reminder.deleted",
        entityType: "Reminder",
        entityId: existing.id,
        metadata: { title: existing.title },
        ip: meta.ip ?? null,
      },
    });
  });

  return { deleted: { id: idRes.data } };
}
