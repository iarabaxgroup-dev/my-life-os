import { Prisma, type Category, type PrismaClient, type Project, type Tag } from "@prisma/client";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors";
import {
  CATEGORY_MODULES,
  createCategorySchema,
  createProjectSchema,
  createTagSchema,
  entityIdParamSchema,
  updateCategorySchema,
  updateProjectSchema,
  updateTagSchema,
  type CategoryModule,
  type ProjectStatus,
} from "./schema";

export interface OrganizationContext {
  userId: string;
}

export interface OrganizationAuditMeta {
  ip?: string | null;
}

export interface CategoryDto {
  id: string;
  spaceId: string;
  module: CategoryModule;
  name: string;
  color: string;
  icon: string;
  createdAt: string;
  updatedAt: string;
}

export interface TagDto {
  id: string;
  spaceId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDto {
  id: string;
  spaceId: string;
  name: string;
  description: string;
  status: ProjectStatus;
  color: string;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

function toCategoryDto(row: Category): CategoryDto {
  return {
    id: row.id,
    spaceId: row.spaceId,
    module: row.module as CategoryModule,
    name: row.name,
    color: row.color,
    icon: row.icon,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toTagDto(row: Tag): TagDto {
  return {
    id: row.id,
    spaceId: row.spaceId,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toProjectDto(row: Project): ProjectDto {
  return {
    id: row.id,
    spaceId: row.spaceId,
    name: row.name,
    description: row.description,
    status: row.status as ProjectStatus,
    color: row.color,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseDueDate(raw: string | null | undefined): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const iso = raw.length === 10 ? `${raw}T00:00:00.000Z` : raw;
  return new Date(iso);
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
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

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function listCategories(
  db: PrismaClient,
  ctx: OrganizationContext,
  moduleFilter?: string | null,
): Promise<{ categories: CategoryDto[] }> {
  const spaceId = await resolveActiveSpaceId(db, ctx.userId);
  if (!spaceId) return { categories: [] };

  let validModule: CategoryModule | undefined;
  if (moduleFilter) {
    if (!(CATEGORY_MODULES as readonly string[]).includes(moduleFilter)) {
      throw new ValidationError("Módulo de categoría no válido");
    }
    validModule = moduleFilter as CategoryModule;
  }

  const rows = await db.category.findMany({
    where: { spaceId, ...(validModule ? { module: validModule } : {}) },
    orderBy: [{ module: "asc" }, { name: "asc" }],
    take: 200,
  });
  return { categories: rows.map(toCategoryDto) };
}

export async function createCategory(
  db: PrismaClient,
  ctx: OrganizationContext,
  rawInput: unknown,
  meta: OrganizationAuditMeta = {},
): Promise<{ category: CategoryDto }> {
  const parsed = createCategorySchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de categoría no válidos");
  }
  const input = parsed.data;

  try {
    const category = await db.$transaction(async (tx) => {
      const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
      if (!spaceId) throw new NotFoundError("Recurso no encontrado");

      const created = await tx.category.create({
        data: {
          spaceId,
          module: input.module,
          name: input.name,
          color: input.color,
          icon: input.icon,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: ctx.userId,
          spaceId,
          action: "category.created",
          entityType: "Category",
          entityId: created.id,
          ip: meta.ip ?? null,
          metadata: { module: created.module },
        },
      });

      return toCategoryDto(created);
    });
    return { category };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new ConflictError("Ya existe una categoría con ese nombre en este módulo");
    }
    throw err;
  }
}

export async function updateCategory(
  db: PrismaClient,
  ctx: OrganizationContext,
  rawId: string,
  rawInput: unknown,
  meta: OrganizationAuditMeta = {},
): Promise<{ category: CategoryDto }> {
  const idParsed = entityIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError("Categoría no encontrada");
  const id = idParsed.data.toLowerCase();

  const parsed = updateCategorySchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de categoría no válidos");
  }
  const patch = parsed.data;

  try {
    const category = await db.$transaction(async (tx) => {
      const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
      if (!spaceId) throw new NotFoundError("Categoría no encontrada");

      const existing = await tx.category.findFirst({ where: { id, spaceId } });
      if (!existing) throw new NotFoundError("Categoría no encontrada");

      const updated = await tx.category.update({
        where: { id: existing.id },
        data: {
          ...(patch.module !== undefined ? { module: patch.module } : {}),
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.color !== undefined ? { color: patch.color } : {}),
          ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          userId: ctx.userId,
          spaceId,
          action: "category.updated",
          entityType: "Category",
          entityId: updated.id,
          ip: meta.ip ?? null,
        },
      });

      return toCategoryDto(updated);
    });
    return { category };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new ConflictError("Ya existe una categoría con ese nombre en este módulo");
    }
    throw err;
  }
}

export async function deleteCategory(
  db: PrismaClient,
  ctx: OrganizationContext,
  rawId: string,
  meta: OrganizationAuditMeta = {},
): Promise<{ deletedId: string }> {
  const idParsed = entityIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError("Categoría no encontrada");
  const id = idParsed.data.toLowerCase();

  await db.$transaction(async (tx) => {
    const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
    if (!spaceId) throw new NotFoundError("Categoría no encontrada");

    const existing = await tx.category.findFirst({ where: { id, spaceId } });
    if (!existing) throw new NotFoundError("Categoría no encontrada");

    await tx.category.delete({ where: { id: existing.id } });
    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "category.deleted",
        entityType: "Category",
        entityId: existing.id,
        ip: meta.ip ?? null,
      },
    });
  });

  return { deletedId: id };
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

export async function listTags(
  db: PrismaClient,
  ctx: OrganizationContext,
): Promise<{ tags: TagDto[] }> {
  const spaceId = await resolveActiveSpaceId(db, ctx.userId);
  if (!spaceId) return { tags: [] };

  const rows = await db.tag.findMany({
    where: { spaceId },
    orderBy: [{ name: "asc" }],
    take: 200,
  });
  return { tags: rows.map(toTagDto) };
}

export async function createTag(
  db: PrismaClient,
  ctx: OrganizationContext,
  rawInput: unknown,
  meta: OrganizationAuditMeta = {},
): Promise<{ tag: TagDto }> {
  const parsed = createTagSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de etiqueta no válidos");
  }
  const input = parsed.data;

  try {
    const tag = await db.$transaction(async (tx) => {
      const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
      if (!spaceId) throw new NotFoundError("Recurso no encontrado");

      const created = await tx.tag.create({
        data: { spaceId, name: input.name },
      });

      await tx.auditLog.create({
        data: {
          userId: ctx.userId,
          spaceId,
          action: "tag.created",
          entityType: "Tag",
          entityId: created.id,
          ip: meta.ip ?? null,
        },
      });

      return toTagDto(created);
    });
    return { tag };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new ConflictError("Ya existe una etiqueta con ese nombre");
    }
    throw err;
  }
}

export async function updateTag(
  db: PrismaClient,
  ctx: OrganizationContext,
  rawId: string,
  rawInput: unknown,
  meta: OrganizationAuditMeta = {},
): Promise<{ tag: TagDto }> {
  const idParsed = entityIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError("Etiqueta no encontrada");
  const id = idParsed.data.toLowerCase();

  const parsed = updateTagSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de etiqueta no válidos");
  }
  const patch = parsed.data;

  try {
    const tag = await db.$transaction(async (tx) => {
      const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
      if (!spaceId) throw new NotFoundError("Etiqueta no encontrada");

      const existing = await tx.tag.findFirst({ where: { id, spaceId } });
      if (!existing) throw new NotFoundError("Etiqueta no encontrada");

      const updated = await tx.tag.update({
        where: { id: existing.id },
        data: { name: patch.name },
      });

      await tx.auditLog.create({
        data: {
          userId: ctx.userId,
          spaceId,
          action: "tag.updated",
          entityType: "Tag",
          entityId: updated.id,
          ip: meta.ip ?? null,
        },
      });

      return toTagDto(updated);
    });
    return { tag };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new ConflictError("Ya existe una etiqueta con ese nombre");
    }
    throw err;
  }
}

export async function deleteTag(
  db: PrismaClient,
  ctx: OrganizationContext,
  rawId: string,
  meta: OrganizationAuditMeta = {},
): Promise<{ deletedId: string }> {
  const idParsed = entityIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError("Etiqueta no encontrada");
  const id = idParsed.data.toLowerCase();

  await db.$transaction(async (tx) => {
    const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
    if (!spaceId) throw new NotFoundError("Etiqueta no encontrada");

    const existing = await tx.tag.findFirst({ where: { id, spaceId } });
    if (!existing) throw new NotFoundError("Etiqueta no encontrada");

    await tx.tag.delete({ where: { id: existing.id } });
    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "tag.deleted",
        entityType: "Tag",
        entityId: existing.id,
        ip: meta.ip ?? null,
      },
    });
  });

  return { deletedId: id };
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export async function listProjects(
  db: PrismaClient,
  ctx: OrganizationContext,
): Promise<{ projects: ProjectDto[] }> {
  const spaceId = await resolveActiveSpaceId(db, ctx.userId);
  if (!spaceId) return { projects: [] };

  const rows = await db.project.findMany({
    where: { spaceId, deletedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
  });
  return { projects: rows.map(toProjectDto) };
}

export async function createProject(
  db: PrismaClient,
  ctx: OrganizationContext,
  rawInput: unknown,
  meta: OrganizationAuditMeta = {},
): Promise<{ project: ProjectDto }> {
  const parsed = createProjectSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de proyecto no válidos");
  }
  const input = parsed.data;

  const project = await db.$transaction(async (tx) => {
    const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
    if (!spaceId) throw new NotFoundError("Recurso no encontrado");

    const created = await tx.project.create({
      data: {
        spaceId,
        name: input.name,
        description: input.description,
        status: input.status,
        color: input.color,
        dueDate: parseDueDate(input.dueDate) ?? null,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "project.created",
        entityType: "Project",
        entityId: created.id,
        ip: meta.ip ?? null,
        metadata: { status: created.status },
      },
    });

    return toProjectDto(created);
  });

  return { project };
}

export async function updateProject(
  db: PrismaClient,
  ctx: OrganizationContext,
  rawId: string,
  rawInput: unknown,
  meta: OrganizationAuditMeta = {},
): Promise<{ project: ProjectDto }> {
  const idParsed = entityIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError("Proyecto no encontrado");
  const id = idParsed.data.toLowerCase();

  const parsed = updateProjectSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de proyecto no válidos");
  }
  const patch = parsed.data;

  const project = await db.$transaction(async (tx) => {
    const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
    if (!spaceId) throw new NotFoundError("Proyecto no encontrado");

    const existing = await tx.project.findFirst({ where: { id, spaceId, deletedAt: null } });
    if (!existing) throw new NotFoundError("Proyecto no encontrado");

    const nextDue = parseDueDate(patch.dueDate);
    const updated = await tx.project.update({
      where: { id: existing.id },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.color !== undefined ? { color: patch.color } : {}),
        ...(nextDue !== undefined ? { dueDate: nextDue } : {}),
      },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "project.updated",
        entityType: "Project",
        entityId: updated.id,
        ip: meta.ip ?? null,
        metadata: { status: updated.status },
      },
    });

    return toProjectDto(updated);
  });

  return { project };
}

export async function deleteProject(
  db: PrismaClient,
  ctx: OrganizationContext,
  rawId: string,
  meta: OrganizationAuditMeta = {},
): Promise<{ deletedId: string }> {
  const idParsed = entityIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError("Proyecto no encontrado");
  const id = idParsed.data.toLowerCase();

  await db.$transaction(async (tx) => {
    const spaceId = await resolveActiveSpaceId(tx, ctx.userId);
    if (!spaceId) throw new NotFoundError("Proyecto no encontrado");

    const existing = await tx.project.findFirst({ where: { id, spaceId, deletedAt: null } });
    if (!existing) throw new NotFoundError("Proyecto no encontrado");

    await tx.project.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "project.deleted",
        entityType: "Project",
        entityId: existing.id,
        ip: meta.ip ?? null,
      },
    });
  });

  return { deletedId: id };
}
