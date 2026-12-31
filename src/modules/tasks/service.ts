import { type Prisma, type PrismaClient, type Task } from "@prisma/client";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  createTaskSchema,
  listTasksQuerySchema,
  taskIdParamSchema,
  updateTaskSchema,
  type TaskPriority,
  type TaskStatus,
} from "./schema";

export interface TaskContext {
  userId: string;
}

export interface TaskAuditMeta {
  ip?: string | null;
}

export interface TaskDto {
  id: string;
  spaceId: string;
  projectId: string | null;
  parentId: string | null;
  categoryId: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: string | null;
  startAt: string | null;
  completedAt: string | null;
  position: number;
  tagIds: string[];
  createdAt: string;
  updatedAt: string;
}

type TaskWithTags = Task & { tags: { tagId: string }[] };

function toTaskDto(row: TaskWithTags): TaskDto {
  return {
    id: row.id,
    spaceId: row.spaceId,
    projectId: row.projectId,
    parentId: row.parentId,
    categoryId: row.categoryId,
    title: row.title,
    description: row.description,
    status: row.status as TaskStatus,
    priority: row.priority as TaskPriority,
    dueAt: row.dueAt ? row.dueAt.toISOString() : null,
    startAt: row.startAt ? row.startAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    position: row.position,
    tagIds: row.tags.map((t) => t.tagId),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseDateTime(raw: string | null | undefined): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const iso = raw.length === 10 ? `${raw}T00:00:00.000Z` : raw;
  return new Date(iso);
}

async function resolveActiveSpaceId(
  db: PrismaClient | Prisma.TransactionClient,
  userId: string,
): Promise<string | null> {
  const space = await db.space.findFirst({
    where: {
      deletedAt: null,
      OR: [{ ownerId: userId }, { members: { some: { userId } } }],
    },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  return space?.id ?? null;
}

async function assertReferencesBelongToSpace(
  tx: Prisma.TransactionClient,
  spaceId: string,
  refs: {
    projectId?: string | null;
    categoryId?: string | null;
    parentId?: string | null;
    tagIds?: string[];
  },
  selfTaskId?: string,
): Promise<string[] | undefined> {
  if (refs.projectId) {
    const project = await tx.project.findFirst({
      where: { id: refs.projectId, spaceId, deletedAt: null },
      select: { id: true },
    });
    if (!project) throw new NotFoundError("Recurso no encontrado");
  }

  if (refs.categoryId) {
    const category = await tx.category.findFirst({
      where: { id: refs.categoryId, spaceId },
      select: { id: true },
    });
    if (!category) throw new NotFoundError("Recurso no encontrado");
  }

  if (refs.parentId) {
    if (selfTaskId && refs.parentId.toLowerCase() === selfTaskId.toLowerCase()) {
      throw new ValidationError("Una tarea no puede ser subtarea de sí misma");
    }
    const parent = await tx.task.findFirst({
      where: { id: refs.parentId, spaceId, deletedAt: null },
      select: { id: true, parentId: true },
    });
    if (!parent) throw new NotFoundError("Recurso no encontrado");

    // Prevenir ciclos en la jerarquía de subtareas
    if (selfTaskId) {
      let cursor: string | null = parent.parentId;
      let depth = 0;
      while (cursor && depth < 50) {
        if (cursor.toLowerCase() === selfTaskId.toLowerCase()) {
          throw new ValidationError("No se permiten ciclos en la jerarquía de subtareas");
        }
        const ancestor = await tx.task.findFirst({
          where: { id: cursor, spaceId, deletedAt: null },
          select: { parentId: true },
        });
        cursor = ancestor?.parentId ?? null;
        depth += 1;
      }
    }
  }

  if (refs.tagIds !== undefined) {
    const uniqueTagIds = [...new Set(refs.tagIds.map((id) => id.toLowerCase()))];
    if (uniqueTagIds.length > 0) {
      const count = await tx.tag.count({
        where: { id: { in: uniqueTagIds }, spaceId },
      });
      if (count !== uniqueTagIds.length) {
        throw new NotFoundError("Recurso no encontrado");
      }
    }
    return uniqueTagIds;
  }

  return undefined;
}

export async function listTasks(
  db: PrismaClient,
  ctx: TaskContext,
  rawQuery: Record<string, string | undefined> = {},
): Promise<{ tasks: TaskDto[] }> {
  const cleaned: Record<string, string> = {};
  if (rawQuery.status) cleaned.status = rawQuery.status;
  if (rawQuery.priority) cleaned.priority = rawQuery.priority;
  if (rawQuery.projectId) cleaned.projectId = rawQuery.projectId;
  if (rawQuery.categoryId) cleaned.categoryId = rawQuery.categoryId;
  if (rawQuery.tagId) cleaned.tagId = rawQuery.tagId;
  if (rawQuery.parentId) cleaned.parentId = rawQuery.parentId;
  if (rawQuery.q) cleaned.q = rawQuery.q;

  const parsed = listTasksQuerySchema.safeParse(cleaned);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Filtros de tareas no válidos");
  }
  const filters = parsed.data;

  const spaceId = await resolveActiveSpaceId(db, ctx.userId);
  if (!spaceId) return { tasks: [] };

  const where: Prisma.TaskWhereInput = {
    spaceId,
    deletedAt: null,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.priority ? { priority: filters.priority } : {}),
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.tagId ? { tags: { some: { tagId: filters.tagId } } } : {}),
    ...(filters.parentId === "root"
      ? { parentId: null }
      : filters.parentId
        ? { parentId: filters.parentId }
        : {}),
    ...(filters.q
      ? {
          OR: [
            { title: { contains: filters.q, mode: "insensitive" } },
            { description: { contains: filters.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const rows = await db.task.findMany({
    where,
    include: { tags: { select: { tagId: true } } },
    orderBy: [{ position: "asc" }, { priority: "asc" }, { createdAt: "desc" }],
    take: 300,
  });

  return { tasks: rows.map(toTaskDto) };
}

export async function getTask(
  db: PrismaClient,
  ctx: TaskContext,
  rawId: string,
): Promise<{ task: TaskDto }> {
  const idParsed = taskIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError("Tarea no encontrada");
  const id = idParsed.data.toLowerCase();

  const spaceId = await resolveActiveSpaceId(db, ctx.userId);
  if (!spaceId) throw new NotFoundError("Tarea no encontrada");

  const row = await db.task.findFirst({
    where: { id, spaceId, deletedAt: null },
    include: { tags: { select: { tagId: true } } },
  });
  if (!row) throw new NotFoundError("Tarea no encontrada");

  return { task: toTaskDto(row) };
}

export async function createTask(
  db: PrismaClient,
  ctx: TaskContext,
  rawInput: unknown,
  meta: TaskAuditMeta = {},
): Promise<{ task: TaskDto }> {
  const parsed = createTaskSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de tarea no válidos");
  }
  const input = parsed.data;

  const task = await db.$transaction(async (tx) => {
    const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
    if (!spaceId) throw new NotFoundError("Recurso no encontrado");

    const uniqueTagIds = await assertReferencesBelongToSpace(tx, spaceId, {
      projectId: input.projectId,
      categoryId: input.categoryId,
      parentId: input.parentId,
      tagIds: input.tagIds,
    });

    const created = await tx.task.create({
      data: {
        spaceId,
        projectId: input.projectId ?? null,
        parentId: input.parentId ?? null,
        categoryId: input.categoryId ?? null,
        title: input.title,
        description: input.description,
        status: input.status,
        priority: input.priority,
        dueAt: parseDateTime(input.dueAt) ?? null,
        startAt: parseDateTime(input.startAt) ?? null,
        completedAt: input.status === "completed" ? new Date() : null,
        position: input.position,
        ...(uniqueTagIds && uniqueTagIds.length > 0
          ? { tags: { createMany: { data: uniqueTagIds.map((tagId) => ({ tagId })) } } }
          : {}),
      },
      include: { tags: { select: { tagId: true } } },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "task.created",
        entityType: "Task",
        entityId: created.id,
        ip: meta.ip ?? null,
        metadata: { status: created.status, priority: created.priority },
      },
    });

    return toTaskDto(created);
  });

  return { task };
}

export async function updateTask(
  db: PrismaClient,
  ctx: TaskContext,
  rawId: string,
  rawInput: unknown,
  meta: TaskAuditMeta = {},
): Promise<{ task: TaskDto }> {
  const idParsed = taskIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError("Tarea no encontrada");
  const id = idParsed.data.toLowerCase();

  const parsed = updateTaskSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de tarea no válidos");
  }
  const patch = parsed.data;

  const task = await db.$transaction(async (tx) => {
    const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
    if (!spaceId) throw new NotFoundError("Tarea no encontrada");

    const existing = await tx.task.findFirst({
      where: { id, spaceId, deletedAt: null },
      select: { id: true, status: true, completedAt: true },
    });
    if (!existing) throw new NotFoundError("Tarea no encontrada");

    const uniqueTagIds = await assertReferencesBelongToSpace(
      tx,
      spaceId,
      {
        projectId: patch.projectId,
        categoryId: patch.categoryId,
        parentId: patch.parentId,
        tagIds: patch.tagIds,
      },
      existing.id,
    );

    let nextCompletedAt: Date | null | undefined;
    if (patch.status !== undefined) {
      if (patch.status === "completed" && existing.status !== "completed") {
        nextCompletedAt = new Date();
      } else if (patch.status !== "completed" && existing.status === "completed") {
        nextCompletedAt = null;
      }
    }

    const nextDueAt = parseDateTime(patch.dueAt);
    const nextStartAt = parseDateTime(patch.startAt);

    if (uniqueTagIds !== undefined) {
      await tx.taskTag.deleteMany({ where: { taskId: existing.id } });
      if (uniqueTagIds.length > 0) {
        await tx.taskTag.createMany({
          data: uniqueTagIds.map((tagId) => ({ taskId: existing.id, tagId })),
        });
      }
    }

    const updated = await tx.task.update({
      where: { id: existing.id },
      data: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
        ...(patch.projectId !== undefined ? { projectId: patch.projectId } : {}),
        ...(patch.parentId !== undefined ? { parentId: patch.parentId } : {}),
        ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
        ...(nextDueAt !== undefined ? { dueAt: nextDueAt } : {}),
        ...(nextStartAt !== undefined ? { startAt: nextStartAt } : {}),
        ...(nextCompletedAt !== undefined ? { completedAt: nextCompletedAt } : {}),
        ...(patch.position !== undefined ? { position: patch.position } : {}),
      },
      include: { tags: { select: { tagId: true } } },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "task.updated",
        entityType: "Task",
        entityId: updated.id,
        ip: meta.ip ?? null,
        metadata: { status: updated.status, priority: updated.priority },
      },
    });

    return toTaskDto(updated);
  });

  return { task };
}

export async function deleteTask(
  db: PrismaClient,
  ctx: TaskContext,
  rawId: string,
  meta: TaskAuditMeta = {},
): Promise<{ deletedId: string }> {
  const idParsed = taskIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError("Tarea no encontrada");
  const id = idParsed.data.toLowerCase();

  await db.$transaction(async (tx) => {
    const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
    if (!spaceId) throw new NotFoundError("Tarea no encontrada");

    const existing = await tx.task.findFirst({
      where: { id, spaceId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) throw new NotFoundError("Tarea no encontrada");

    await tx.task.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "task.deleted",
        entityType: "Task",
        entityId: existing.id,
        ip: meta.ip ?? null,
      },
    });
  });

  return { deletedId: id };
}
