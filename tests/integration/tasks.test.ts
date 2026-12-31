import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import { createCategory, createProject, createTag } from "@/modules/organization";
import { createTask, deleteTask, getTask, listTasks, updateTask } from "@/modules/tasks";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

let testDb: TestDatabase;
let ownerDb: PrismaClient;
let db: PrismaClient;
let userAId: string;
let userBId: string;

beforeAll(async () => {
  testDb = await startTestDatabase();
  ownerDb = new PrismaClient({ datasourceUrl: testDb.url });
  db = new PrismaClient({ datasourceUrl: testDb.appUrl });

  const userA = await ownerDb.user.create({
    data: { email: "tasks-a@test.local", passwordHash: "hash-a", displayName: "Tasks A" },
  });
  userAId = userA.id;
  await ownerDb.space.create({
    data: {
      name: "Personal A",
      type: "personal",
      ownerId: userAId,
      members: { create: { userId: userAId, role: "owner" } },
    },
  });

  const userB = await ownerDb.user.create({
    data: { email: "tasks-b@test.local", passwordHash: "hash-b", displayName: "Tasks B" },
  });
  userBId = userB.id;
  await ownerDb.space.create({
    data: {
      name: "Personal B",
      type: "personal",
      ownerId: userBId,
      members: { create: { userId: userBId, role: "owner" } },
    },
  });
}, 120_000);

afterAll(async () => {
  await db?.$disconnect();
  await ownerDb?.$disconnect();
  await testDb?.stop();
});

describe("F3-02 tasks & subtasks integration (mylifeos_app)", () => {
  it("CRUD de Task + TaskTag, completedAt automático, subtareas, filtros y AuditLog", async () => {
    const { project } = await createProject(db, { userId: userAId }, { name: "Lanzamiento" });
    const { category } = await createCategory(
      db,
      { userId: userAId },
      {
        module: "tasks",
        name: "Producto",
      },
    );
    const { tag: tagUrgent } = await createTag(db, { userId: userAId }, { name: "urgente" });
    const { tag: tagQa } = await createTag(db, { userId: userAId }, { name: "qa" });

    const { task: parent } = await createTask(
      db,
      { userId: userAId },
      {
        title: "Publicar v0.3",
        description: "Checklist de salida",
        priority: 1,
        projectId: project.id,
        categoryId: category.id,
        dueAt: "2027-04-01",
        tagIds: [tagUrgent.id, tagQa.id],
      },
    );
    expect(parent.completedAt).toBeNull();
    expect(parent.tagIds).toHaveLength(2);

    const { task: child } = await createTask(
      db,
      { userId: userAId },
      {
        title: "Revisar notas de versión",
        parentId: parent.id,
        priority: 2,
        projectId: project.id,
        tagIds: [tagQa.id],
      },
    );
    expect(child.parentId).toBe(parent.id);

    // Filtros: status, priority, projectId, categoryId, tagId, parentId, q
    expect((await listTasks(db, { userId: userAId }, { parentId: "root" })).tasks).toHaveLength(1);
    expect((await listTasks(db, { userId: userAId }, { parentId: parent.id })).tasks).toHaveLength(
      1,
    );
    expect((await listTasks(db, { userId: userAId }, { priority: "1" })).tasks).toHaveLength(1);
    expect((await listTasks(db, { userId: userAId }, { tagId: tagUrgent.id })).tasks).toHaveLength(
      1,
    );
    expect((await listTasks(db, { userId: userAId }, { q: "versión" })).tasks).toHaveLength(1);

    // completedAt automático al completar y al reabrir
    const done = await updateTask(db, { userId: userAId }, parent.id, { status: "completed" });
    expect(done.task.completedAt).not.toBeNull();

    const reopened = await updateTask(db, { userId: userAId }, parent.id, {
      status: "in_progress",
    });
    expect(reopened.task.completedAt).toBeNull();

    // Auto-referencia y ciclo en parentId -> 400 ValidationError
    await expect(
      updateTask(db, { userId: userAId }, parent.id, { parentId: parent.id }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      updateTask(db, { userId: userAId }, parent.id, { parentId: child.id }),
    ).rejects.toBeInstanceOf(ValidationError);

    // Aislamiento D-022: User B no puede leer, mutar ni referenciar recursos de User A
    await expect(getTask(db, { userId: userBId }, parent.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      updateTask(db, { userId: userBId }, parent.id, { status: "cancelled" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteTask(db, { userId: userBId }, parent.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      createTask(db, { userId: userBId }, { title: "Cross project", projectId: project.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createTask(db, { userId: userBId }, { title: "Cross category", categoryId: category.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createTask(db, { userId: userBId }, { title: "Cross parent", parentId: parent.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createTask(db, { userId: userBId }, { title: "Cross tag", tagIds: [tagUrgent.id] }),
    ).rejects.toBeInstanceOf(NotFoundError);

    await deleteTask(db, { userId: userAId }, child.id);
    await deleteTask(db, { userId: userAId }, parent.id);
    expect((await listTasks(db, { userId: userAId })).tasks).toHaveLength(0);

    const logs = await ownerDb.auditLog.findMany({
      where: { entityType: "Task", entityId: parent.id },
      orderBy: { createdAt: "asc" },
    });
    expect(logs.map((l) => l.action)).toEqual([
      "task.created",
      "task.updated",
      "task.updated",
      "task.deleted",
    ]);
  });
});
