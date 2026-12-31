import type { PrismaClient } from "@prisma/client";
import { NotFoundError, ValidationError } from "@/core/errors";
export interface GoalActor {
  userId: string;
  spaceId?: string;
}

async function resolveActorSpace(db: PrismaClient, actor: GoalActor): Promise<string> {
  if (actor.spaceId) {
    const m = await db.spaceMember.findFirst({
      where: { spaceId: actor.spaceId, userId: actor.userId },
      select: { spaceId: true },
    });
    if (!m) throw new NotFoundError("Recurso no encontrado");
    return m.spaceId;
  }
  const m = await db.spaceMember.findFirst({
    where: { userId: actor.userId },
    orderBy: { createdAt: "asc" },
    select: { spaceId: true },
  });
  if (!m) throw new NotFoundError("Recurso no encontrado");
  return m.spaceId;
}
import { computeGoalProgress } from "./progress";
import {
  createGoalLinkSchema,
  createGoalSchema,
  goalIdParamSchema,
  goalLinkIdParamSchema,
  listGoalsQuerySchema,
  updateGoalSchema,
} from "./schema";
import type {
  GoalDto,
  GoalLinkDto,
  GoalLinkEntityType,
  GoalProgressMode,
  GoalStatus,
} from "./schema-types";

export interface GoalAuditContext {
  ip?: string | null;
  userAgent?: string | null;
}

type GoalRow = {
  id: string;
  spaceId: string;
  title: string;
  description: string;
  targetDate: string | null;
  status: string;
  progressMode: string;
  manualProgress: number;
  categoryId: string | null;
  createdAt: Date;
  updatedAt: Date;
  links: Array<{
    id: string;
    goalId: string;
    entityType: string;
    entityId: string;
    createdAt: Date;
  }>;
};

async function assertCategoryBelongsToSpace(
  db: PrismaClient,
  spaceId: string,
  categoryId: string,
): Promise<void> {
  const cat = await db.category.findFirst({
    where: { id: categoryId, spaceId },
    select: { id: true },
  });
  if (!cat) {
    throw new NotFoundError("Recurso no encontrado");
  }
}

async function assertLinkEntityBelongsToSpace(
  db: PrismaClient,
  spaceId: string,
  entityType: GoalLinkEntityType,
  entityId: string,
): Promise<void> {
  if (entityType === "task") {
    const task = await db.task.findFirst({
      where: { id: entityId, spaceId, deletedAt: null },
      select: { id: true },
    });
    if (!task) throw new NotFoundError("Recurso no encontrado");
    return;
  }
  const project = await db.project.findFirst({
    where: { id: entityId, spaceId, deletedAt: null },
    select: { id: true },
  });
  if (!project) throw new NotFoundError("Recurso no encontrado");
}

async function hydrateGoals(
  db: PrismaClient,
  spaceId: string,
  rows: GoalRow[],
): Promise<GoalDto[]> {
  if (rows.length === 0) return [];

  const taskIds = new Set<string>();
  const projectIds = new Set<string>();
  for (const g of rows) {
    for (const l of g.links) {
      if (l.entityType === "task") taskIds.add(l.entityId);
      else if (l.entityType === "project") projectIds.add(l.entityId);
    }
  }

  const [directTasks, projectTasks, projects] = await Promise.all([
    taskIds.size > 0
      ? db.task.findMany({
          where: { id: { in: [...taskIds] }, spaceId, deletedAt: null },
          select: { id: true, title: true, status: true, deletedAt: true },
        })
      : Promise.resolve([]),
    projectIds.size > 0
      ? db.task.findMany({
          where: { projectId: { in: [...projectIds] }, spaceId, deletedAt: null },
          select: { id: true, projectId: true, status: true, deletedAt: true },
        })
      : Promise.resolve([]),
    projectIds.size > 0
      ? db.project.findMany({
          where: { id: { in: [...projectIds] }, spaceId, deletedAt: null },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  const directTaskMap = new Map(directTasks.map((t) => [t.id, t]));
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const tasksByProject = new Map<string, typeof projectTasks>();
  for (const t of projectTasks) {
    if (!t.projectId) continue;
    const arr = tasksByProject.get(t.projectId) ?? [];
    arr.push(t);
    tasksByProject.set(t.projectId, arr);
  }

  return rows.map((row) => {
    const computableTasks: Array<{ id: string; status: string; deletedAt: Date | null }> = [];
    const links: GoalLinkDto[] = row.links.map((l) => {
      let entityTitle: string | null = null;
      if (l.entityType === "task") {
        const t = directTaskMap.get(l.entityId);
        if (t) {
          entityTitle = t.title;
          computableTasks.push(t);
        }
      } else if (l.entityType === "project") {
        const p = projectMap.get(l.entityId);
        if (p) {
          entityTitle = p.name;
          const pTasks = tasksByProject.get(l.entityId) ?? [];
          for (const pt of pTasks) {
            computableTasks.push(pt);
          }
        }
      }
      return {
        id: l.id,
        goalId: l.goalId,
        entityType: l.entityType as GoalLinkEntityType,
        entityId: l.entityId,
        entityTitle,
        createdAt: l.createdAt.toISOString(),
      };
    });

    const progressMode = row.progressMode as GoalProgressMode;
    const breakdown = computeGoalProgress(progressMode, row.manualProgress, computableTasks);

    return {
      id: row.id,
      spaceId: row.spaceId,
      title: row.title,
      description: row.description,
      targetDate: row.targetDate,
      status: row.status as GoalStatus,
      progressMode,
      manualProgress: row.manualProgress,
      categoryId: row.categoryId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      links,
      progress: breakdown.progress,
      completedCount: breakdown.completedCount,
      totalCount: breakdown.totalCount,
    };
  });
}

export async function listGoals(
  db: PrismaClient,
  actor: GoalActor,
  rawQuery?: Record<string, string | undefined>,
): Promise<{ goals: GoalDto[] }> {
  const spaceId = await resolveActorSpace(db, actor);
  const parsed = listGoalsQuerySchema.safeParse(rawQuery ?? {});
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Parámetros no válidos");
  }

  const rows = await db.goal.findMany({
    where: {
      spaceId,
      deletedAt: null,
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...(parsed.data.categoryId ? { categoryId: parsed.data.categoryId } : {}),
    },
    include: { links: { orderBy: { createdAt: "asc" } } },
    orderBy: [{ createdAt: "desc" }],
  });

  const goals = await hydrateGoals(db, spaceId, rows);
  return { goals };
}

export async function getGoalById(
  db: PrismaClient,
  actor: GoalActor,
  rawId: string,
): Promise<{ goal: GoalDto }> {
  const idParsed = goalIdParamSchema.safeParse(rawId);
  if (!idParsed.success) {
    throw new NotFoundError("Recurso no encontrado");
  }
  const spaceId = await resolveActorSpace(db, actor);
  const row = await db.goal.findFirst({
    where: { id: idParsed.data, spaceId, deletedAt: null },
    include: { links: { orderBy: { createdAt: "asc" } } },
  });
  if (!row) {
    throw new NotFoundError("Recurso no encontrado");
  }
  const [goal] = await hydrateGoals(db, spaceId, [row]);
  return { goal: goal! };
}

export async function createGoal(
  db: PrismaClient,
  actor: GoalActor,
  rawBody: unknown,
  audit: GoalAuditContext = {},
): Promise<{ goal: GoalDto }> {
  const parsed = createGoalSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Datos no válidos");
  }
  const spaceId = await resolveActorSpace(db, actor);
  if (parsed.data.categoryId) {
    await assertCategoryBelongsToSpace(db, spaceId, parsed.data.categoryId);
  }

  const created = await db.$transaction(async (tx) => {
    const row = await tx.goal.create({
      data: {
        spaceId,
        title: parsed.data.title,
        description: parsed.data.description ?? "",
        targetDate: parsed.data.targetDate ?? null,
        status: parsed.data.status ?? "active",
        progressMode: parsed.data.progressMode ?? "MANUAL",
        manualProgress: parsed.data.manualProgress ?? 0,
        categoryId: parsed.data.categoryId ?? null,
      },
      include: { links: true },
    });
    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        action: "goal.created",
        entityType: "Goal",
        entityId: row.id,
        ip: audit.ip ?? null,
      },
    });
    return row;
  });

  const [goal] = await hydrateGoals(db, spaceId, [created]);
  return { goal: goal! };
}

export async function updateGoal(
  db: PrismaClient,
  actor: GoalActor,
  rawId: string,
  rawBody: unknown,
  audit: GoalAuditContext = {},
): Promise<{ goal: GoalDto }> {
  const idParsed = goalIdParamSchema.safeParse(rawId);
  if (!idParsed.success) {
    throw new NotFoundError("Recurso no encontrado");
  }
  const parsed = updateGoalSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Datos no válidos");
  }

  const spaceId = await resolveActorSpace(db, actor);
  const existing = await db.goal.findFirst({
    where: { id: idParsed.data, spaceId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) {
    throw new NotFoundError("Recurso no encontrado");
  }

  if (parsed.data.categoryId) {
    await assertCategoryBelongsToSpace(db, spaceId, parsed.data.categoryId);
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.goal.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(parsed.data.targetDate !== undefined ? { targetDate: parsed.data.targetDate } : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.progressMode !== undefined
          ? { progressMode: parsed.data.progressMode }
          : {}),
        ...(parsed.data.manualProgress !== undefined
          ? { manualProgress: parsed.data.manualProgress }
          : {}),
        ...(parsed.data.categoryId !== undefined ? { categoryId: parsed.data.categoryId } : {}),
      },
      include: { links: { orderBy: { createdAt: "asc" } } },
    });
    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        action: "goal.updated",
        entityType: "Goal",
        entityId: row.id,
        ip: audit.ip ?? null,
      },
    });
    return row;
  });

  const [goal] = await hydrateGoals(db, spaceId, [updated]);
  return { goal: goal! };
}

export async function deleteGoal(
  db: PrismaClient,
  actor: GoalActor,
  rawId: string,
  audit: GoalAuditContext = {},
): Promise<{ deleted: true }> {
  const idParsed = goalIdParamSchema.safeParse(rawId);
  if (!idParsed.success) {
    throw new NotFoundError("Recurso no encontrado");
  }
  const spaceId = await resolveActorSpace(db, actor);
  const existing = await db.goal.findFirst({
    where: { id: idParsed.data, spaceId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) {
    throw new NotFoundError("Recurso no encontrado");
  }

  await db.$transaction(async (tx) => {
    await tx.goal.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        action: "goal.deleted",
        entityType: "Goal",
        entityId: existing.id,
        ip: audit.ip ?? null,
      },
    });
  });

  return { deleted: true };
}

export async function createGoalLink(
  db: PrismaClient,
  actor: GoalActor,
  rawGoalId: string,
  rawBody: unknown,
  audit: GoalAuditContext = {},
): Promise<{ goal: GoalDto; link: GoalLinkDto }> {
  const idParsed = goalIdParamSchema.safeParse(rawGoalId);
  if (!idParsed.success) {
    throw new NotFoundError("Recurso no encontrado");
  }
  const parsed = createGoalLinkSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Datos no válidos");
  }

  const spaceId = await resolveActorSpace(db, actor);
  const existing = await db.goal.findFirst({
    where: { id: idParsed.data, spaceId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) {
    throw new NotFoundError("Recurso no encontrado");
  }

  await assertLinkEntityBelongsToSpace(db, spaceId, parsed.data.entityType, parsed.data.entityId);

  const linkRow = await db.$transaction(async (tx) => {
    const link = await tx.goalLink.upsert({
      where: {
        goalId_entityType_entityId: {
          goalId: existing.id,
          entityType: parsed.data.entityType,
          entityId: parsed.data.entityId,
        },
      },
      create: {
        goalId: existing.id,
        entityType: parsed.data.entityType,
        entityId: parsed.data.entityId,
      },
      update: {},
    });
    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        action: "goal.link.created",
        entityType: "GoalLink",
        entityId: link.id,
        ip: audit.ip ?? null,
      },
    });
    return link;
  });

  const { goal } = await getGoalById(db, actor, existing.id);
  const linkDto = goal.links.find((l) => l.id === linkRow.id)!;
  return { goal, link: linkDto };
}

export async function deleteGoalLink(
  db: PrismaClient,
  actor: GoalActor,
  rawGoalId: string,
  rawLinkId: string,
  audit: GoalAuditContext = {},
): Promise<{ goal: GoalDto; deleted: true }> {
  const goalIdParsed = goalIdParamSchema.safeParse(rawGoalId);
  const linkIdParsed = goalLinkIdParamSchema.safeParse(rawLinkId);
  if (!goalIdParsed.success || !linkIdParsed.success) {
    throw new NotFoundError("Recurso no encontrado");
  }

  const spaceId = await resolveActorSpace(db, actor);
  const goalRow = await db.goal.findFirst({
    where: { id: goalIdParsed.data, spaceId, deletedAt: null },
    select: { id: true },
  });
  if (!goalRow) {
    throw new NotFoundError("Recurso no encontrado");
  }

  const linkRow = await db.goalLink.findFirst({
    where: { id: linkIdParsed.data, goalId: goalRow.id },
    select: { id: true },
  });
  if (!linkRow) {
    throw new NotFoundError("Recurso no encontrado");
  }

  await db.$transaction(async (tx) => {
    await tx.goalLink.delete({ where: { id: linkRow.id } });
    await tx.auditLog.create({
      data: {
        userId: actor.userId,
        action: "goal.link.deleted",
        entityType: "GoalLink",
        entityId: linkRow.id,
        ip: audit.ip ?? null,
      },
    });
  });

  const { goal } = await getGoalById(db, actor, goalRow.id);
  return { goal, deleted: true };
}
