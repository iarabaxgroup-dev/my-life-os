import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  createHabit,
  deleteHabit,
  getHabitById,
  listHabitLogs,
  listHabits,
  updateHabit,
  upsertHabitLog,
} from "@/modules/habits";
import { createCategory } from "@/modules/organization";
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
    data: { email: "habits-a@test.local", passwordHash: "hash-a", displayName: "Habits A" },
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
    data: { email: "habits-b@test.local", passwordHash: "hash-b", displayName: "Habits B" },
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

describe("F3-05 · integración Habit + HabitLog bajo mylifeos_app", () => {
  it("CRUD, archivado, upsert idempotente de logs con rachas, D-022 y AuditLog", async () => {
    const { category: catA } = await createCategory(
      db,
      { userId: userAId },
      { module: "habits", name: "Salud", color: "#10b981" },
    );
    const { category: catB } = await createCategory(
      db,
      { userId: userBId },
      { module: "habits", name: "Privada B", color: "#ef4444" },
    );

    const { habit: hA } = await createHabit(
      db,
      { userId: userAId },
      {
        name: "Beber 2L de agua",
        description: "Hidratación diaria",
        frequency: { kind: "daily" },
        targetPerPeriod: 1,
        startDate: "2026-12-28",
        categoryId: catA.id,
        color: "#10b981",
      },
      {},
      "2026-12-30",
    );
    expect(hA.stats.currentStreak).toBe(0);

    // D-022: categoryId ajeno -> 404
    await expect(
      createHabit(db, { userId: userAId }, { name: "Cruzado", categoryId: catB.id }),
    ).rejects.toThrow(NotFoundError);

    // Registrar 3 días consecutivos e idempotencia en el mismo día
    await upsertHabitLog(
      db,
      { userId: userAId },
      hA.id,
      { date: "2026-12-28", value: 1 },
      {},
      "2026-12-30",
    );
    await upsertHabitLog(
      db,
      { userId: userAId },
      hA.id,
      { date: "2026-12-29", value: 1 },
      {},
      "2026-12-30",
    );
    const up3 = await upsertHabitLog(
      db,
      { userId: userAId },
      hA.id,
      { date: "2026-12-30", value: 1 },
      {},
      "2026-12-30",
    );
    expect(up3.habit.stats.currentStreak).toBe(3);
    expect(up3.habit.stats.bestStreak).toBe(3);
    expect(up3.habit.stats.todayCompleted).toBe(true);

    // Re-upsert en la misma fecha actualiza el valor sin duplicar filas
    const up3Again = await upsertHabitLog(
      db,
      { userId: userAId },
      hA.id,
      { date: "2026-12-30", value: 2 },
      {},
      "2026-12-30",
    );
    expect(up3Again.log.value).toBe(2);
    const logs = await listHabitLogs(db, { userId: userAId }, hA.id);
    expect(logs.logs).toHaveLength(3);

    // D-022: User B no puede leer, editar, registrar logs ni borrar hábito de User A
    await expect(getHabitById(db, { userId: userBId }, hA.id)).rejects.toThrow(NotFoundError);
    await expect(updateHabit(db, { userId: userBId }, hA.id, { name: "Hack" })).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      upsertHabitLog(db, { userId: userBId }, hA.id, { date: "2026-12-30", value: 1 }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteHabit(db, { userId: userBId }, hA.id)).rejects.toThrow(NotFoundError);

    // Archivar excluye del listado por defecto y aparece con includeArchived=true
    const { habit: archived } = await updateHabit(db, { userId: userAId }, hA.id, {
      archived: true,
    });
    expect(archived.archivedAt).not.toBeNull();

    const activeList = await listHabits(db, { userId: userAId });
    expect(activeList.habits).toEqual([]);
    const allList = await listHabits(db, { userId: userAId }, { includeArchived: "true" });
    expect(allList.habits.map((h) => h.id)).toEqual([hA.id]);

    // Query inválida -> 400
    await expect(listHabits(db, { userId: userAId }, { bad: "1" })).rejects.toThrow(
      ValidationError,
    );

    // Soft-delete
    await deleteHabit(db, { userId: userAId }, hA.id);
    await expect(getHabitById(db, { userId: userAId }, hA.id)).rejects.toThrow(NotFoundError);

    const audits = await db.auditLog.findMany({
      where: { userId: userAId, entityType: { in: ["Habit", "HabitLog"] } },
      select: { action: true },
    });
    const actions = new Set(audits.map((a) => a.action));
    expect(actions.has("habit.created")).toBe(true);
    expect(actions.has("habit.updated")).toBe(true);
    expect(actions.has("habit.deleted")).toBe(true);
    expect(actions.has("habit.log.upserted")).toBe(true);
  });
});
