import type { CalendarEvent, Prisma, PrismaClient } from "@prisma/client";
import { NotFoundError, ValidationError } from "@/core/errors";
import { expandEventOccurrences } from "./rrule";
import {
  calendarEventIdParamSchema,
  createCalendarEventSchema,
  listCalendarEventsQuerySchema,
  parseCalendarDateTime,
  updateCalendarEventSchema,
  type CalendarEventDto,
  type CalendarOccurrenceDto,
} from "./schema";

export interface CalendarActor {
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

function toEventDto(row: CalendarEvent): CalendarEventDto {
  return {
    id: row.id,
    spaceId: row.spaceId,
    title: row.title,
    description: row.description,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    allDay: row.allDay,
    rrule: row.rrule,
    exdates: row.exdates.map((d) => d.toISOString()),
    timezone: row.timezone,
    categoryId: row.categoryId,
    color: row.color,
    taskId: row.taskId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function normalizeRRule(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return null;
  return trimmed.startsWith("RRULE:") ? trimmed.slice(6) : trimmed;
}

async function assertReferencesBelongToSpace(
  db: PrismaClient | Prisma.TransactionClient,
  spaceId: string,
  refs: { categoryId?: string | null; taskId?: string | null },
): Promise<void> {
  if (refs.categoryId) {
    const cat = await db.category.findFirst({
      where: { id: refs.categoryId, spaceId },
      select: { id: true },
    });
    if (!cat) throw new NotFoundError("Categoría no encontrada");
  }

  if (refs.taskId) {
    const task = await db.task.findFirst({
      where: { id: refs.taskId, spaceId, deletedAt: null },
      select: { id: true },
    });
    if (!task) throw new NotFoundError("Tarea no encontrada");
  }
}

export async function listCalendarEvents(
  db: PrismaClient,
  actor: CalendarActor,
  rawQuery?: Record<string, string | undefined>,
): Promise<{ events: CalendarEventDto[]; occurrences: CalendarOccurrenceDto[] }> {
  const spaceId = await resolvePersonalSpaceId(db, actor.userId);

  const cleaned = Object.fromEntries(
    Object.entries(rawQuery ?? {}).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== "",
    ),
  );

  const parsed = listCalendarEventsQuerySchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new ValidationError("Parámetros de consulta de calendario no válidos", {
      details: parsed.error.issues,
    });
  }

  const q = parsed.data;
  const where: Prisma.CalendarEventWhereInput = {
    spaceId,
    deletedAt: null,
  };
  if (q.categoryId) where.categoryId = q.categoryId;
  if (q.taskId) where.taskId = q.taskId;

  const fromDate = q.from ? parseCalendarDateTime(q.from) : null;
  const toDate = q.to ? parseCalendarDateTime(q.to) : null;

  if (fromDate && toDate) {
    // Eventos no recurrentes que solapan [from, to], o recurrentes cuyo startAt <= to.
    where.OR = [
      { rrule: null, startAt: { lte: toDate }, endAt: { gte: fromDate } },
      { rrule: { not: null }, startAt: { lte: toDate } },
    ];
  }

  const rows = await db.calendarEvent.findMany({
    where,
    orderBy: [{ startAt: "asc" }, { createdAt: "desc" }],
  });

  const events = rows.map(toEventDto);

  if (fromDate && toDate) {
    const occurrences: CalendarOccurrenceDto[] = [];
    for (const ev of events) {
      occurrences.push(...expandEventOccurrences(ev, fromDate, toDate));
    }
    occurrences.sort((a, b) => a.occurrenceStartAt.localeCompare(b.occurrenceStartAt));
    return { events, occurrences };
  }

  const occurrences: CalendarOccurrenceDto[] = events.map((ev) => ({
    eventId: ev.id,
    occurrenceStartAt: ev.startAt,
    occurrenceEndAt: ev.endAt,
    isRecurring: ev.rrule !== null,
    title: ev.title,
    description: ev.description,
    allDay: ev.allDay,
    timezone: ev.timezone,
    categoryId: ev.categoryId,
    color: ev.color,
    taskId: ev.taskId,
    rrule: ev.rrule,
  }));

  return { events, occurrences };
}

export async function getCalendarEventById(
  db: PrismaClient,
  actor: CalendarActor,
  rawId: string,
): Promise<{ event: CalendarEventDto }> {
  const idRes = calendarEventIdParamSchema.safeParse(rawId);
  if (!idRes.success) throw new NotFoundError("Evento no encontrado");

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const row = await db.calendarEvent.findFirst({
    where: { id: idRes.data, spaceId, deletedAt: null },
  });
  if (!row) throw new NotFoundError("Evento no encontrado");

  return { event: toEventDto(row) };
}

export async function createCalendarEvent(
  db: PrismaClient,
  actor: CalendarActor,
  rawInput: unknown,
  meta: AuditMeta = {},
): Promise<{ event: CalendarEventDto }> {
  const parsed = createCalendarEventSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError("Datos de evento no válidos", {
      details: parsed.error.issues,
    });
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const input = parsed.data;
  const startAt = parseCalendarDateTime(input.startAt);
  const endAt = parseCalendarDateTime(input.endAt);
  const exdates = (input.exdates ?? []).map(parseCalendarDateTime);

  const created = await db.$transaction(async (tx) => {
    await assertReferencesBelongToSpace(tx, spaceId, {
      categoryId: input.categoryId ?? null,
      taskId: input.taskId ?? null,
    });

    const row = await tx.calendarEvent.create({
      data: {
        spaceId,
        title: input.title,
        description: input.description,
        startAt,
        endAt,
        allDay: input.allDay,
        rrule: normalizeRRule(input.rrule),
        exdates,
        timezone: input.timezone,
        categoryId: input.categoryId ?? null,
        color: input.color ?? null,
        taskId: input.taskId ?? null,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "calendar.event.created",
        entityType: "CalendarEvent",
        entityId: row.id,
        metadata: {
          title: row.title,
          startAt: row.startAt.toISOString(),
          endAt: row.endAt.toISOString(),
          allDay: row.allDay,
          rrule: row.rrule,
        },
        ip: meta.ip ?? null,
      },
    });

    return row;
  });

  return { event: toEventDto(created) };
}

export async function updateCalendarEvent(
  db: PrismaClient,
  actor: CalendarActor,
  rawId: string,
  rawInput: unknown,
  meta: AuditMeta = {},
): Promise<{ event: CalendarEventDto }> {
  const idRes = calendarEventIdParamSchema.safeParse(rawId);
  if (!idRes.success) throw new NotFoundError("Evento no encontrado");

  const parsed = updateCalendarEventSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError("Datos de evento no válidos", {
      details: parsed.error.issues,
    });
  }

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);
  const input = parsed.data;

  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.calendarEvent.findFirst({
      where: { id: idRes.data, spaceId, deletedAt: null },
    });
    if (!existing) throw new NotFoundError("Evento no encontrado");

    const nextStartAt =
      input.startAt !== undefined ? parseCalendarDateTime(input.startAt) : existing.startAt;
    const nextEndAt =
      input.endAt !== undefined ? parseCalendarDateTime(input.endAt) : existing.endAt;
    if (nextEndAt.getTime() < nextStartAt.getTime()) {
      throw new ValidationError("La fecha de fin debe ser igual o posterior a la de inicio");
    }

    await assertReferencesBelongToSpace(tx, spaceId, {
      categoryId: input.categoryId !== undefined ? input.categoryId : undefined,
      taskId: input.taskId !== undefined ? input.taskId : undefined,
    });

    const data: Prisma.CalendarEventUncheckedUpdateInput = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description;
    if (input.startAt !== undefined) data.startAt = nextStartAt;
    if (input.endAt !== undefined) data.endAt = nextEndAt;
    if (input.allDay !== undefined) data.allDay = input.allDay;
    if (input.rrule !== undefined) data.rrule = normalizeRRule(input.rrule);
    if (input.exdates !== undefined) data.exdates = input.exdates.map(parseCalendarDateTime);
    if (input.timezone !== undefined) data.timezone = input.timezone;
    if (input.categoryId !== undefined) data.categoryId = input.categoryId;
    if (input.color !== undefined) data.color = input.color;
    if (input.taskId !== undefined) data.taskId = input.taskId;

    const row = await tx.calendarEvent.update({
      where: { id: existing.id },
      data,
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "calendar.event.updated",
        entityType: "CalendarEvent",
        entityId: row.id,
        metadata: {
          title: row.title,
          startAt: row.startAt.toISOString(),
          endAt: row.endAt.toISOString(),
        },
        ip: meta.ip ?? null,
      },
    });

    return row;
  });

  return { event: toEventDto(updated) };
}

export async function deleteCalendarEvent(
  db: PrismaClient,
  actor: CalendarActor,
  rawId: string,
  meta: AuditMeta = {},
): Promise<{ deleted: { id: string } }> {
  const idRes = calendarEventIdParamSchema.safeParse(rawId);
  if (!idRes.success) throw new NotFoundError("Evento no encontrado");

  const spaceId = await resolvePersonalSpaceId(db, actor.userId);

  await db.$transaction(async (tx) => {
    const existing = await tx.calendarEvent.findFirst({
      where: { id: idRes.data, spaceId, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!existing) throw new NotFoundError("Evento no encontrado");

    await tx.calendarEvent.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        spaceId,
        action: "calendar.event.deleted",
        entityType: "CalendarEvent",
        entityId: existing.id,
        metadata: { title: existing.title },
        ip: meta.ip ?? null,
      },
    });
  });

  return { deleted: { id: idRes.data } };
}
