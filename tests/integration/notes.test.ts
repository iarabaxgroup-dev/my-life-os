import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import { createNote, deleteNote, listNotes, updateNote } from "@/modules/notes";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

let db: TestDatabase;
let prisma: PrismaClient;
let appPrisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
  appPrisma = new PrismaClient({ datasourceUrl: db.appUrl });
}, 120_000);

afterAll(async () => {
  await appPrisma?.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Note", "DesktopTemplate", "DesktopSnapshot", "WidgetInstance", "Desktop", "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

async function seedUser(email: string) {
  const user = await prisma.user.create({
    data: { email, passwordHash: "x", displayName: email.split("@")[0]! },
  });
  const space = await prisma.space.create({
    data: { name: "Espacio", type: "personal", ownerId: user.id },
  });
  await prisma.spaceMember.create({
    data: { spaceId: space.id, userId: user.id, role: "owner" },
  });
  return { user, space };
}

describe("F2-11: servicio Note bajo rol mylifeos_app", () => {
  it("crea, lista (fijadas primero), edita, borra (soft-delete) y aísla entre usuarios (D-022)", async () => {
    const a = await seedUser("notes-a@example.test");
    const b = await seedUser("notes-b@example.test");

    const { note: n1 } = await createNote(
      appPrisma,
      { userId: a.user.id },
      {
        title: "Compra",
        content: "Leche y café",
      },
    );
    const { note: n2 } = await createNote(
      appPrisma,
      { userId: a.user.id },
      {
        content: "Llamar al dentista",
        pinned: true,
      },
    );

    const listed = await listNotes(appPrisma, { userId: a.user.id });
    expect(listed.notes.map((n) => n.id)).toEqual([n2.id, n1.id]);

    // Editar contenido y fijar n1
    const { note: updated } = await updateNote(appPrisma, { userId: a.user.id }, n1.id, {
      content: "Leche, café y pan",
      pinned: true,
    });
    expect(updated.content).toBe("Leche, café y pan");
    expect(updated.pinned).toBe(true);

    // Usuario B no ve ni puede mutar/borrar las notas de A → 404 (D-022)
    expect((await listNotes(appPrisma, { userId: b.user.id })).notes).toHaveLength(0);
    await expect(
      updateNote(appPrisma, { userId: b.user.id }, n1.id, { content: "Hack" }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteNote(appPrisma, { userId: b.user.id }, n1.id)).rejects.toThrow(
      NotFoundError,
    );

    // Validación estricta → 400
    await expect(
      createNote(appPrisma, { userId: a.user.id }, { content: "Ok", extra: true }),
    ).rejects.toThrow(ValidationError);

    // Soft-delete de n1
    const del = await deleteNote(appPrisma, { userId: a.user.id }, n1.id);
    expect(del.deletedId).toBe(n1.id);
    expect((await listNotes(appPrisma, { userId: a.user.id })).notes.map((n) => n.id)).toEqual([
      n2.id,
    ]);
    await expect(deleteNote(appPrisma, { userId: a.user.id }, n1.id)).rejects.toThrow(
      NotFoundError,
    );
  });
});
