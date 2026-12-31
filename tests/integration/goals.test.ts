import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  createGoal,
  createGoalLink,
  deleteGoal,
  deleteGoalLink,
  getGoalById,
  listGoals,
  updateGoal,
} from "@/modules/goals";
import { createCategory, createProject } from "@/modules/organization";
import { createTask, updateTask } from "@/modules/tasks";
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
    data: { email: "goals-a@test.local", passwordHash: "hash-a", displayName: "Goals A" },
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
    data: { email: "goals-b@test.local", passwordHash: "hash-b", displayName: "Goals B" },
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

describe("F3-06 · integración Goal + GoalLink bajo mylifeos_app", () => {
  it("CRUD, progreso MANUAL/AUTO con deduplicación tarea+proyecto, filtros, D-022 y AuditLog", async () => {
    const { category: catA } = await createCategory(
      db,
      { userId: userAId },
      { module: "goals", name: "Producto", color: "#2563eb" },
    );
    const { category: catB } = await createCategory(
      db,
      { userId: userBId },
      { module: "goals", name: "Ajena B", color: "#ef4444" },
    );

    const { project: projA } = await createProject(db, { userId: userAId }, { name: "Proyecto A" });
    const { project: projB } = await createProject(db, { userId: userBId }, { name: "Proyecto B" });

    const { task: t1 } = await createTask(
      db,
      { userId: userAId },
      { title: "Tarea 1 proyecto A", projectId: projA.id },
    );
    await updateTask(db, { userId: userAId }, t1.id, { status: "completed" });
    await createTask(db, { userId: userAId }, { title: "Tarea 2 proyecto A", projectId: projA.id });

    // Crear objetivo MANUAL
    const { goal: gA } = await createGoal(
      db,
      { userId: userAId },
      {
        title: "Entregar Fase 3",
        description: "Objetivo principal",
        progressMode: "MANUAL",
        manualProgress: 40,
        categoryId: catA.id,
      },
    );
    expect(gA.progress).toBe(40);

    // D-022: categoryId ajeno -> 404
    await expect(
      createGoal(db, { userId: userAId }, { title: "Cruzado", categoryId: catB.id }),
    ).rejects.toThrow(NotFoundError);

    // Cambiar a AUTO (sin enlaces -> 0 %)
    const { goal: gAuto0 } = await updateGoal(db, { userId: userAId }, gA.id, {
      progressMode: "AUTO",
    });
    expect(gAuto0.progress).toBe(0);
    expect(gAuto0.totalCount).toBe(0);

    // Vincular proyecto A (2 tareas: 1 completada, 1 pendiente -> 50 %)
    const linkProj = await createGoalLink(db, { userId: userAId }, gA.id, {
      entityType: "project",
      entityId: projA.id,
    });
    expect(linkProj.goal.progress).toBe(50);
    expect(linkProj.goal.completedCount).toBe(1);
    expect(linkProj.goal.totalCount).toBe(2);

    // Vincular t1 directamente (ya incluida vía projA) -> deduplicada, sigue siendo 1/2 (50 %)
    const linkTask = await createGoalLink(db, { userId: userAId }, gA.id, {
      entityType: "task",
      entityId: t1.id,
    });
    expect(linkTask.goal.progress).toBe(50);
    expect(linkTask.goal.completedCount).toBe(1);
    expect(linkTask.goal.totalCount).toBe(2);

    // D-022: vincular proyecto de User B -> 404
    await expect(
      createGoalLink(db, { userId: userAId }, gA.id, {
        entityType: "project",
        entityId: projB.id,
      }),
    ).rejects.toThrow(NotFoundError);

    // D-022: User B no puede leer, editar, vincular, desvincular ni borrar objetivo de User A
    await expect(getGoalById(db, { userId: userBId }, gA.id)).rejects.toThrow(NotFoundError);
    await expect(updateGoal(db, { userId: userBId }, gA.id, { title: "Hack" })).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      createGoalLink(db, { userId: userBId }, gA.id, {
        entityType: "project",
        entityId: projB.id,
      }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteGoalLink(db, { userId: userBId }, gA.id, linkProj.link.id)).rejects.toThrow(
      NotFoundError,
    );
    await expect(deleteGoal(db, { userId: userBId }, gA.id)).rejects.toThrow(NotFoundError);

    // Desvincular proyecto A -> queda solo t1 (completada) -> 100 %
    const afterUnlink = await deleteGoalLink(db, { userId: userAId }, gA.id, linkProj.link.id);
    expect(afterUnlink.goal.progress).toBe(100);
    expect(afterUnlink.goal.completedCount).toBe(1);
    expect(afterUnlink.goal.totalCount).toBe(1);

    // Filtros por status y categoryId
    const filtered = await listGoals(
      db,
      { userId: userAId },
      {
        status: "active",
        categoryId: catA.id,
      },
    );
    expect(filtered.goals.map((g) => g.id)).toEqual([gA.id]);
    await expect(listGoals(db, { userId: userAId }, { bad: "1" })).rejects.toThrow(ValidationError);

    // Soft-delete
    await deleteGoal(db, { userId: userAId }, gA.id);
    await expect(getGoalById(db, { userId: userAId }, gA.id)).rejects.toThrow(NotFoundError);

    // AuditLog
    const audits = await db.auditLog.findMany({
      where: { userId: userAId, entityType: { in: ["Goal", "GoalLink"] } },
      select: { action: true },
    });
    const actions = new Set(audits.map((a) => a.action));
    expect(actions.has("goal.created")).toBe(true);
    expect(actions.has("goal.updated")).toBe(true);
    expect(actions.has("goal.deleted")).toBe(true);
    expect(actions.has("goal.link.created")).toBe(true);
    expect(actions.has("goal.link.deleted")).toBe(true);
  });
});
