import type { Habit, HabitLog, Prisma, PrismaClient } from "@prisma/client";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  createHabitSchema,
  habitFrequencySchema,
  habitIdParamSchema,
  listHabitLogsQuerySchema,
  listHabitsQuerySchema,
  updateHabitSchema,
  upsertHabitLogSchema,
  type HabitDto,
  type HabitFrequency,
  type HabitLogDto,
} from "./schema";
import { computeHabitStats, formatUtcDate } from "./streaks";

export interface HabitActor {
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
  if (!space) throw new NotFoundError("Espacio personal no encontrado");
  return space.id;
}

function toLogDto(row: HabitLog): HabitLogDto {
  return {
    id: row.id,
    habitId: row.habitId,
    date: row.date,
    value: row.value,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseStoredFrequency(raw: Prisma.JsonValue): HabitFrequency {
  const parsed = habitFrequencySchema.safeParse(raw);
  return parsed.success ? parsed.data : { kind: "daily" };
}

function toHabitDto(row: Habit, logs: HabitLog[], todayStr: string): HabitDto {
  const frequency = parseStoredFrequency(row.frequency);
  const stats = computeHabitStats(
    { frequency, targetPerPeriod: row.targetPerPeriod, startDate: row.startDate },
    logs.map((l) => ({ date: l.date, value: l.value })),
    todayStr,
  );
  const recentLogs = [...logs]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 30)
    .map(toLogDto);

  return {
    id: row.id,
    spaceId: row.spaceId,
    name: row.name,
    description: row.description,
    frequency,
    targetPerPeriod: row.targetPerPeriod,
    startDate: row.startDate,
    categoryId: row.categoryId,
    color: row.color,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    stats,
    recentLogs,
  };
}

async function assertCategoryBelongsToSpace(
  db: PrismaClient | Prisma.TransactionClient,
  spaceId: string,
  categoryId: string | null | undefined,
): Promise<void> {
  if (!categoryId) return;
  const cat = await db.category.findFirst({
    where: { id: categoryId, spaceId },
    select: { id: true },
  });
  if (!cat) throw new NotFoundError("Categoría no encontrada");
}

export async function listHabits(
  db: PrismaClient,
  actor: HabitActor,
  rawQuery?: Record<string, string | undefined>,
  todayStr: string = formatUtcDate(new Date()),
): Promise<{ habits: HabitDto[] }> {
  const spaceId = await resolvePersonalSpaceId(db, actor.userId);

  const cleaned = Object.fromEntries(
    Object.entries(rawQuery ?? {}).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== "",
    ),
  );
  const parsed = listHabitsQuerySchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new ValidationError("Parámetros de consulta de hábitos no válidos", {
      details: parsed.error.issues,
    });
  }

  const q = parsed.data;
  const where: Prisma.HabitWhereInput = {
    spaceId,
    deletedAt: null,
  };
  if (q.includeArchived !== "true") {
    where.archivedAt = null;
  }
  if (q.categoryId) where.categoryId = q.categoryId;

  const rows = await db.habit.findMany({
    where,
    include: { logs: true },
    orderBy: [{ createdAt: "desc" }],
  });

  return { habits: rows.map((row) => toHabitDto(row, row.logs, todayStr)) };
}

export async function getHabitById(
  db: PrismaClient,
  actor: HabitActor,
  rawId: string,
  todayStr: string = formatUtcDate(new Date()),
): Promise<{ habit: HabitDto }> {
  const idRes = habitIdParamSchema.safeParse(rawId);
  if (!idRes.success) throw new NotFoundError("Hábito no encontrado");

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const row = await db.habit.findFirst({
    where: { id: idRes.data, spaceId, deletedAt: null },
    include: { logs: true },
  });
  if (!row) throw new NotFoundError("Hábito no encontrado");

  return { habit: toHabitDto(row, row.logs, todayStr) };
}

export async function createHabit(
  db: PrismaClient,
  actor: HabitActor,
  rawInput: unknown,
  meta: AuditMeta = {},
  todayStr: string = formatUtcDate(new Date()),
): Promise<{ habit: HabitDto }> {
  const parsed = createHabitSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError("Datos de hábito no válidos", {
      details: parsed.error.issues,
    });
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const input = parsed.data;

  const created = await db.$transaction(async (tx) => {
    await assertCategoryBelongsToSpace(tx, spaceId, input.categoryId);

    const row = await tx.habit.create({
      data: {
        spaceId,
        name: input.name,
        description: input.description,
        frequency: input.frequency as unknown as Prisma.InputJsonValue,
        targetPerPeriod: input.targetPerPeriod,
        startDate: input.startDate,
        categoryId: input.categoryId ?? null,
        color: input.color ?? null,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "habit.created",
        entityType: "Habit",
        entityId: row.id,
        metadata: {
          name: row.name,
          frequencyKind: input.frequency.kind,
          targetPerPeriod: row.targetPerPeriod,
        },
        ip: meta.ip ?? null,
      },
    });

    return row;
  });

  return { habit: toHabitDto(created, [], todayStr) };
}

export async function updateHabit(
  db: PrismaClient,
  actor: HabitActor,
  rawId: string,
  rawInput: unknown,
  meta: AuditMeta = {},
  todayStr: string = formatUtcDate(new Date()),
): Promise<{ habit: HabitDto }> {
  const idRes = habitIdParamSchema.safeParse(rawId);
  if (!idRes.success) throw new NotFoundError("Hábito no encontrado");

  const parsed = updateHabitSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError("Datos de hábito no válidos", {
      details: parsed.error.issues,
    });
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const input = parsed.data;

  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.habit.findFirst({
      where: { id: idRes.data, spaceId, deletedAt: null },
      select: { id: true, archivedAt: true },
    });
    if (!existing) throw new NotFoundError("Hábito no encontrado");

    if (input.categoryId !== undefined) {
      await assertCategoryBelongsToSpace(tx, spaceId, input.categoryId);
    }

    const data: Prisma.HabitUncheckedUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.description !== undefined) data.description = input.description;
    if (input.frequency !== undefined) {
      data.frequency = input.frequency as unknown as Prisma.InputJsonValue;
    }
    if (input.targetPerPeriod !== undefined) data.targetPerPeriod = input.targetPerPeriod;
    if (input.startDate !== undefined) data.startDate = input.startDate;
    if (input.categoryId !== undefined) data.categoryId = input.categoryId;
    if (input.color !== undefined) data.color = input.color;
    if (input.archived !== undefined) {
      data.archivedAt = input.archived ? (existing.archivedAt ?? new Date()) : null;
    }

    const row = await tx.habit.update({
      where: { id: existing.id },
      data,
      include: { logs: true },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "habit.updated",
        entityType: "Habit",
        entityId: row.id,
        metadata: { name: row.name, archived: row.archivedAt !== null },
        ip: meta.ip ?? null,
      },
    });

    return row;
  });

  return { habit: toHabitDto(updated, updated.logs, todayStr) };
}

export async function deleteHabit(
  db: PrismaClient,
  actor: HabitActor,
  rawId: string,
  meta: AuditMeta = {},
): Promise<{ deleted: { id: string } }> {
  const idRes = habitIdParamSchema.safeParse(rawId);
  if (!idRes.success) throw new NotFoundError("Hábito no encontrado");

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);

  await db.$transaction(async (tx) => {
    const existing = await tx.habit.findFirst({
      where: { id: idRes.data, spaceId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!existing) throw new NotFoundError("Hábito no encontrado");

    await tx.habit.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "habit.deleted",
        entityType: "Habit",
        entityId: existing.id,
        metadata: { name: existing.name },
        ip: meta.ip ?? null,
      },
    });
  });

  return { deleted: { id: idRes.data } };
}

export async function listHabitLogs(
  db: PrismaClient,
  actor: HabitActor,
  rawHabitId: string,
  rawQuery?: Record<string, string | undefined>,
): Promise<{ logs: HabitLogDto[] }> {
  const idRes = habitIdParamSchema.safeParse(rawHabitId);
  if (!idRes.success) throw new NotFoundError("Hábito no encontrado");

  const cleaned = Object.fromEntries(
    Object.entries(rawQuery ?? {}).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== "",
    ),
  );
  const parsed = listHabitLogsQuerySchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new ValidationError("Parámetros de consulta de registros no válidos", {
      details: parsed.error.issues,
    });
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const habit = await db.habit.findFirst({
    where: { id: idRes.data, spaceId, deletedAt: null },
    select: { id: true },
  });
  if (!habit) throw new NotFoundError("Hábito no encontrado");

  const where: Prisma.HabitLogWhereInput = { habitId: habit.id };
  if (parsed.data.from || parsed.data.to) {
    where.date = {
      ...(parsed.data.from ? { gte: parsed.data.from } : {}),
      ...(parsed.data.to ? { lte: parsed.data.to } : {}),
    };
  }

  const logs = await db.habitLog.findMany({
    where,
    orderBy: [{ date: "desc" }],
  });

  return { logs: logs.map(toLogDto) };
}

export async function upsertHabitLog(
  db: PrismaClient,
  actor: HabitActor,
  rawHabitId: string,
  rawInput: unknown,
  meta: AuditMeta = {},
  todayStr: string = formatUtcDate(new Date()),
): Promise<{ log: HabitLogDto; habit: HabitDto }> {
  const idRes = habitIdParamSchema.safeParse(rawHabitId);
  if (!idRes.success) throw new NotFoundError("Hábito no encontrado");

  const parsed = upsertHabitLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError("Datos de registro de hábito no válidos", {
      details: parsed.error.issues,
    });
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const input = parsed.data;

  const { logRow, habitRow } = await db.$transaction(async (tx) => {
    const existing = await tx.habit.findFirst({
      where: { id: idRes.data, spaceId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) throw new NotFoundError("Hábito no encontrado");

    const log = await tx.habitLog.upsert({
      where: { habitId_date: { habitId: existing.id, date: input.date } },
      create: { habitId: existing.id, date: input.date, value: input.value },
      update: { value: input.value },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "habit.log.upserted",
        entityType: "HabitLog",
        entityId: log.id,
        metadata: { habitId: existing.id, date: input.date, value: input.value },
        ip: meta.ip ?? null,
      },
    });

    const refreshed = await tx.habit.findFirstOrThrow({
      where: { id: existing.id },
      include: { logs: true },
    });

    return { logRow: log, habitRow: refreshed };
  });

  return {
    log: toLogDto(logRow),
    habit: toHabitDto(habitRow, habitRow.logs, todayStr),
  };
}
