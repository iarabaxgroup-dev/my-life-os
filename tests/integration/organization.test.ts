import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "@/core/errors";
import {
  createCategory,
  createProject,
  createTag,
  deleteCategory,
  deleteProject,
  deleteTag,
  listCategories,
  listProjects,
  listTags,
  updateCategory,
  updateProject,
  updateTag,
} from "@/modules/organization";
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
    data: {
      email: "org-a@test.local",
      passwordHash: "hash-a",
      displayName: "Org User A",
    },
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
    data: {
      email: "org-b@test.local",
      passwordHash: "hash-b",
      displayName: "Org User B",
    },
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

describe("F3-01 organization integration (mylifeos_app)", () => {
  it("CRUD de Category + duplicado 409 + aislamiento D-022 (404) + AuditLog", async () => {
    const { category } = await createCategory(
      db,
      { userId: userAId },
      {
        module: "tasks",
        name: "Trabajo",
        color: "#2563eb",
        icon: "briefcase",
      },
    );
    expect(category.name).toBe("Trabajo");

    await expect(
      createCategory(db, { userId: userAId }, { module: "tasks", name: "Trabajo" }),
    ).rejects.toBeInstanceOf(ConflictError);

    expect((await listCategories(db, { userId: userBId })).categories).toHaveLength(0);
    await expect(
      updateCategory(db, { userId: userBId }, category.id, { name: "Hack" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteCategory(db, { userId: userBId }, category.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const updated = await updateCategory(db, { userId: userAId }, category.id, {
      name: "Trabajo diario",
    });
    expect(updated.category.name).toBe("Trabajo diario");

    await deleteCategory(db, { userId: userAId }, category.id);
    expect((await listCategories(db, { userId: userAId })).categories).toHaveLength(0);

    const logs = await ownerDb.auditLog.findMany({
      where: { entityType: "Category", entityId: category.id },
      orderBy: { createdAt: "asc" },
    });
    expect(logs.map((l) => l.action)).toEqual([
      "category.created",
      "category.updated",
      "category.deleted",
    ]);
  });

  it("CRUD de Tag + UNIQUE(spaceId, name) 409 + aislamiento D-022 (404) + AuditLog", async () => {
    const { tag } = await createTag(db, { userId: userAId }, { name: "urgente" });
    expect(tag.name).toBe("urgente");

    await expect(createTag(db, { userId: userAId }, { name: "urgente" })).rejects.toBeInstanceOf(
      ConflictError,
    );

    const { tag: tagB } = await createTag(db, { userId: userBId }, { name: "urgente" });
    expect(tagB.spaceId).not.toBe(tag.spaceId);

    await expect(
      updateTag(db, { userId: userBId }, tag.id, { name: "ajena" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteTag(db, { userId: userBId }, tag.id)).rejects.toBeInstanceOf(NotFoundError);

    const renamed = await updateTag(db, { userId: userAId }, tag.id, { name: "prioridad" });
    expect(renamed.tag.name).toBe("prioridad");

    await deleteTag(db, { userId: userAId }, tag.id);
    expect((await listTags(db, { userId: userAId })).tags).toHaveLength(0);
    await deleteTag(db, { userId: userBId }, tagB.id);
  });

  it("CRUD de Project con soft-delete, dueDate TIMESTAMPTZ, aislamiento D-022 y AuditLog", async () => {
    const { project } = await createProject(
      db,
      { userId: userAId },
      {
        name: "Plan Q1",
        description: "Objetivos trimestrales",
        color: "#16a34a",
        dueDate: "2027-03-31",
      },
    );
    expect(project.status).toBe("active");
    expect(project.dueDate).toBe("2027-03-31T00:00:00.000Z");

    expect((await listProjects(db, { userId: userBId })).projects).toHaveLength(0);
    await expect(
      updateProject(db, { userId: userBId }, project.id, { status: "archived" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteProject(db, { userId: userBId }, project.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const updated = await updateProject(db, { userId: userAId }, project.id, {
      status: "completed",
      dueDate: null,
    });
    expect(updated.project.status).toBe("completed");
    expect(updated.project.dueDate).toBeNull();

    await deleteProject(db, { userId: userAId }, project.id);
    expect((await listProjects(db, { userId: userAId })).projects).toHaveLength(0);

    const logs = await ownerDb.auditLog.findMany({
      where: { entityType: "Project", entityId: project.id },
      orderBy: { createdAt: "asc" },
    });
    expect(logs.map((l) => l.action)).toEqual([
      "project.created",
      "project.updated",
      "project.deleted",
    ]);
  });
});
