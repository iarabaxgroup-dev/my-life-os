import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEventById,
  listCalendarEvents,
  updateCalendarEvent,
} from "@/modules/calendar";
import { createCategory } from "@/modules/organization";
import { createReminder } from "@/modules/reminders";
import { createTask } from "@/modules/tasks";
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
    data: { email: "cal-a@test.local", passwordHash: "hash-a", displayName: "Cal A" },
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
    data: { email: "cal-b@test.local", passwordHash: "hash-b", displayName: "Cal B" },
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

describe("F3-04 · integración CalendarEvent bajo mylifeos_app", () => {
  it("CRUD, rrule + exdates en rango [from, to], D-022 en categoryId/taskId/event reminders y AuditLog", async () => {
    const { category: catA } = await createCategory(
      db,
      { userId: userAId },
      { module: "calendar", name: "Reuniones", color: "#3b82f6" },
    );
    const { category: catB } = await createCategory(
      db,
      { userId: userBId },
      { module: "calendar", name: "Privada B", color: "#ef4444" },
    );
    const { task: taskA } = await createTask(db, { userId: userAId }, { title: "Preparar demo" });
    const { task: taskB } = await createTask(db, { userId: userBId }, { title: "Secreta B" });

    // Crear evento recurrente con exdate, categoría y tarea propia
    const { event: recurring } = await createCalendarEvent(
      db,
      { userId: userAId },
      {
        title: "Sync semanal",
        description: "Revisión de avances",
        startAt: "2027-07-05T09:00:00.000Z",
        endAt: "2027-07-05T10:00:00.000Z",
        rrule: "FREQ=WEEKLY;COUNT=4",
        exdates: ["2027-07-12T09:00:00.000Z"],
        timezone: "Europe/Madrid",
        categoryId: catA.id,
        color: "#6366f1",
        taskId: taskA.id,
      },
    );
    expect(recurring.rrule).toBe("FREQ=WEEKLY;COUNT=4");
    expect(recurring.exdates).toEqual(["2027-07-12T09:00:00.000Z"]);

    // Consulta por rango expande 3 ocurrencias (4 - 1 exdate)
    const range = await listCalendarEvents(
      db,
      { userId: userAId },
      { from: "2027-07-01T00:00:00.000Z", to: "2027-07-31T23:59:59.999Z" },
    );
    expect(range.events).toHaveLength(1);
    expect(range.occurrences.map((o) => o.occurrenceStartAt.slice(0, 10))).toEqual([
      "2027-07-05",
      "2027-07-19",
      "2027-07-26",
    ]);

    // D-022: referencias a categoryId / taskId de otro Space -> 404
    await expect(
      createCalendarEvent(
        db,
        { userId: userAId },
        {
          title: "Cruzado cat",
          startAt: "2027-07-05T09:00:00.000Z",
          endAt: "2027-07-05T10:00:00.000Z",
          categoryId: catB.id,
        },
      ),
    ).rejects.toThrow(NotFoundError);

    await expect(
      createCalendarEvent(
        db,
        { userId: userAId },
        {
          title: "Cruzado task",
          startAt: "2027-07-05T09:00:00.000Z",
          endAt: "2027-07-05T10:00:00.000Z",
          taskId: taskB.id,
        },
      ),
    ).rejects.toThrow(NotFoundError);

    // D-022: User B no puede leer, editar, borrar ni vincular un recordatorio al evento de User A
    await expect(getCalendarEventById(db, { userId: userBId }, recurring.id)).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      updateCalendarEvent(db, { userId: userBId }, recurring.id, { title: "Hack" }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteCalendarEvent(db, { userId: userBId }, recurring.id)).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      createReminder(
        db,
        { userId: userBId },
        {
          title: "Aviso ajeno",
          entityType: "event",
          entityId: recurring.id,
          remindAt: "2027-07-05T08:30:00.000Z",
        },
      ),
    ).rejects.toThrow(NotFoundError);

    // User A sí puede crear un recordatorio vinculado a su propio evento
    const { reminder: evRem } = await createReminder(
      db,
      { userId: userAId },
      {
        title: "Aviso 30m antes",
        entityType: "event",
        entityId: recurring.id,
        remindAt: "2027-07-05T08:30:00.000Z",
      },
    );
    expect(evRem.entityType).toBe("event");
    expect(evRem.entityId).toBe(recurring.id);

    // PATCH con endAt < startAt -> ValidationError (400)
    await expect(
      updateCalendarEvent(db, { userId: userAId }, recurring.id, {
        endAt: "2027-07-05T08:00:00.000Z",
      }),
    ).rejects.toThrow(ValidationError);

    // PATCH válido + DELETE (soft delete)
    const { event: updated } = await updateCalendarEvent(db, { userId: userAId }, recurring.id, {
      title: "Sync semanal actualizada",
    });
    expect(updated.title).toBe("Sync semanal actualizada");

    await deleteCalendarEvent(db, { userId: userAId }, recurring.id);
    await expect(getCalendarEventById(db, { userId: userAId }, recurring.id)).rejects.toThrow(
      NotFoundError,
    );

    const audits = await db.auditLog.findMany({
      where: { userId: userAId, entityType: "CalendarEvent" },
      select: { action: true },
    });
    const actions = new Set(audits.map((a) => a.action));
    expect(actions.has("calendar.event.created")).toBe(true);
    expect(actions.has("calendar.event.updated")).toBe(true);
    expect(actions.has("calendar.event.deleted")).toBe(true);
  });
});
