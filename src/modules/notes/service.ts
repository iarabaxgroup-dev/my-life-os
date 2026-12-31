import type { Note, Prisma, PrismaClient } from "@prisma/client";
import { NotFoundError, ValidationError } from "@/core/errors";
import { createNoteSchema, noteIdParamSchema, updateNoteSchema } from "./schema";

const NOTE_NOT_FOUND = "Nota no encontrada";
const MAX_NOTES_LIST = 50;

export interface NoteContext {
  userId: string;
}

export interface NoteAuditMeta {
  ip?: string | null;
}

export interface NoteDto {
  id: string;
  spaceId: string;
  title: string;
  content: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

function toNoteDto(row: Note): NoteDto {
  return {
    id: row.id,
    spaceId: row.spaceId,
    title: row.title,
    content: row.content,
    pinned: row.pinned,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function resolveUserActiveSpaceId(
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

export async function listNotes(db: PrismaClient, ctx: NoteContext): Promise<{ notes: NoteDto[] }> {
  const spaceId = await resolveUserActiveSpaceId(db, ctx.userId);
  if (!spaceId) return { notes: [] };

  const rows = await db.note.findMany({
    where: {
      userId: ctx.userId,
      spaceId,
      deletedAt: null,
    },
    orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }, { id: "desc" }],
    take: MAX_NOTES_LIST,
  });

  return { notes: rows.map(toNoteDto) };
}

export async function createNote(
  db: PrismaClient,
  ctx: NoteContext,
  rawInput: unknown,
  meta: NoteAuditMeta = {},
): Promise<{ note: NoteDto }> {
  const parsed = createNoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de nota no válidos");
  }
  const input = parsed.data;

  const note = await db.$transaction(async (tx) => {
    const spaceId = await resolveUserActiveSpaceId(tx, ctx.userId);
    if (!spaceId) throw new NotFoundError(NOTE_NOT_FOUND);

    const created = await tx.note.create({
      data: {
        userId: ctx.userId,
        spaceId,
        title: input.title,
        content: input.content,
        pinned: input.pinned,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId,
        action: "note.created",
        entityType: "Note",
        entityId: created.id,
        ip: meta.ip ?? null,
        metadata: { pinned: created.pinned, hasTitle: created.title.length > 0 },
      },
    });

    return toNoteDto(created);
  });

  return { note };
}

export async function updateNote(
  db: PrismaClient,
  ctx: NoteContext,
  rawId: string,
  rawInput: unknown,
  meta: NoteAuditMeta = {},
): Promise<{ note: NoteDto }> {
  const idParsed = noteIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError(NOTE_NOT_FOUND);
  const noteId = idParsed.data.toLowerCase();

  const parsed = updateNoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de nota no válidos");
  }
  const patch = parsed.data;

  const note = await db.$transaction(async (tx) => {
    const existing = await tx.note.findFirst({
      where: {
        id: noteId,
        userId: ctx.userId,
        deletedAt: null,
        space: { deletedAt: null },
      },
    });
    if (!existing) throw new NotFoundError(NOTE_NOT_FOUND);

    const nextTitle = patch.title !== undefined ? patch.title : existing.title;
    const nextContent = patch.content !== undefined ? patch.content : existing.content;
    if (nextTitle.trim().length === 0 && nextContent.trim().length === 0) {
      throw new ValidationError("La nota no puede quedar vacía", {
        details: [{ path: ["content"], code: "custom", message: "Escribe un título o contenido" }],
      });
    }

    const updated = await tx.note.update({
      where: { id: existing.id },
      data: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.content !== undefined ? { content: patch.content } : {}),
        ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
      },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: existing.spaceId,
        action: "note.updated",
        entityType: "Note",
        entityId: updated.id,
        ip: meta.ip ?? null,
        metadata: { pinned: updated.pinned },
      },
    });

    return toNoteDto(updated);
  });

  return { note };
}

export async function deleteNote(
  db: PrismaClient,
  ctx: NoteContext,
  rawId: string,
  meta: NoteAuditMeta = {},
): Promise<{ deletedId: string }> {
  const idParsed = noteIdParamSchema.safeParse(rawId);
  if (!idParsed.success) throw new NotFoundError(NOTE_NOT_FOUND);
  const noteId = idParsed.data.toLowerCase();

  await db.$transaction(async (tx) => {
    const existing = await tx.note.findFirst({
      where: {
        id: noteId,
        userId: ctx.userId,
        deletedAt: null,
        space: { deletedAt: null },
      },
    });
    if (!existing) throw new NotFoundError(NOTE_NOT_FOUND);

    await tx.note.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        userId: ctx.userId,
        spaceId: existing.spaceId,
        action: "note.deleted",
        entityType: "Note",
        entityId: existing.id,
        ip: meta.ip ?? null,
      },
    });
  });

  return { deletedId: noteId };
}
