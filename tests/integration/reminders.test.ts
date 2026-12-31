import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import { listNotifications, updateNotificationPreference } from "@/modules/notifications";
import {
  createReminder,
  deleteReminder,
  getReminderById,
  listReminders,
  updateReminder,
} from "@/modules/reminders";
import { createTask } from "@/modules/tasks";
import { processDueReminders, reminderDedupeKey, runWorkerTick } from "@/worker/jobs";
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
    data: { email: "reminders-a@test.local", passwordHash: "hash-a", displayName: "Rem A" },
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
    data: { email: "reminders-b@test.local", passwordHash: "hash-b", displayName: "Rem B" },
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

describe("F3-03 · integración Reminder + worker node-cron bajo mylifeos_app", () => {
  it("CRUD de recordatorios, vinculación con tarea, filtros, D-022 y AuditLog", async () => {
    const { task: taskA } = await createTask(db, { userId: userAId }, { title: "Tarea A" });
    const { task: taskB } = await createTask(db, { userId: userBId }, { title: "Tarea B" });

    // Crear recordatorio vinculado a tarea propia
    const { reminder: rTask } = await createReminder(
      db,
      { userId: userAId },
      {
        title: "Revisar Tarea A",
        entityType: "task",
        entityId: taskA.id,
        remindAt: "2027-06-01T10:00:00.000Z",
      },
    );
    expect(rTask.entityType).toBe("task");
    expect(rTask.entityId).toBe(taskA.id);
    expect(rTask.sentAt).toBeNull();

    // Crear recordatorio personalizado
    const { reminder: rCustom } = await createReminder(
      db,
      { userId: userAId },
      {
        title: "Llamar al dentista",
        entityType: "custom",
        remindAt: "2027-06-02T09:00:00.000Z",
      },
    );
    expect(rCustom.entityType).toBe("custom");
    expect(rCustom.entityId).toBeNull();

    // Referencia a tarea de otro Space -> 404 (D-022)
    await expect(
      createReminder(
        db,
        { userId: userAId },
        {
          title: "Intento cruzado",
          entityType: "task",
          entityId: taskB.id,
          remindAt: "2027-06-01T10:00:00.000Z",
        },
      ),
    ).rejects.toThrow(NotFoundError);

    // D-022: User B no puede leer, editar ni borrar recordatorios de User A
    await expect(getReminderById(db, { userId: userBId }, rTask.id)).rejects.toThrow(NotFoundError);
    await expect(
      updateReminder(db, { userId: userBId }, rTask.id, { title: "Hack" }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteReminder(db, { userId: userBId }, rTask.id)).rejects.toThrow(NotFoundError);

    // Filtros
    const onlyTasks = await listReminders(db, { userId: userAId }, { entityType: "task" });
    expect(onlyTasks.reminders.map((r) => r.id)).toEqual([rTask.id]);

    const byEntity = await listReminders(db, { userId: userAId }, { entityId: taskA.id });
    expect(byEntity.reminders.map((r) => r.id)).toEqual([rTask.id]);

    // Actualizar título y validar rechazo de query desconocida
    const { reminder: renamed } = await updateReminder(db, { userId: userAId }, rCustom.id, {
      title: "Llamar al dentista lunes",
    });
    expect(renamed.title).toBe("Llamar al dentista lunes");

    await expect(listReminders(db, { userId: userAId }, { nope: "1" })).rejects.toThrow(
      ValidationError,
    );

    // Borrar (soft delete)
    await deleteReminder(db, { userId: userAId }, rCustom.id);
    await expect(getReminderById(db, { userId: userAId }, rCustom.id)).rejects.toThrow(
      NotFoundError,
    );

    const audits = await db.auditLog.findMany({
      where: { userId: userAId, entityType: "Reminder" },
      select: { action: true },
    });
    const actions = new Set(audits.map((a) => a.action));
    expect(actions.has("reminder.created")).toBe(true);
    expect(actions.has("reminder.updated")).toBe(true);
    expect(actions.has("reminder.deleted")).toBe(true);

    // Limpieza del recordatorio futuro para aislar el siguiente test del worker
    await deleteReminder(db, { userId: userAId }, rTask.id);
  });

  it("worker dispara recordatorios vencidos sin duplicados y respeta NotificationPreference", async () => {
    const pastIso = "2026-01-10T08:00:00.000Z";
    const futureIso = "2028-01-10T08:00:00.000Z";
    const now = new Date("2026-01-10T08:05:00.000Z");

    const { reminder: dueA } = await createReminder(
      db,
      { userId: userAId },
      { title: "Aviso vencido A", remindAt: pastIso },
    );
    const { reminder: futureA } = await createReminder(
      db,
      { userId: userAId },
      { title: "Aviso futuro A", remindAt: futureIso },
    );

    // User B desactiva `reminder.due` en sus preferencias
    await updateNotificationPreference(db, userBId, {
      type: "reminder.due",
      enabled: false,
      leadDays: 1,
    });
    const { reminder: dueB } = await createReminder(
      db,
      { userId: userBId },
      { title: "Aviso silenciado B", remindAt: pastIso },
    );

    // Primera pasada del worker vía runWorkerTick (usa DEFAULT_WORKER_RULES -> reminders.due)
    const tick1 = await runWorkerTick(db, undefined, now, {
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
    });
    expect(tick1.errors).toEqual([]);
    expect(tick1.rulesExecuted).toBeGreaterThanOrEqual(1);
    expect(tick1.notificationsCreated).toBe(1);

    // Segunda pasada inmediata -> 0 procesados, 0 notificaciones duplicadas
    const pass2 = await processDueReminders(db, now);
    expect(pass2.processedCount).toBe(0);
    expect(pass2.notificationsCreated).toBe(0);

    // User A tiene exactamente 1 notificación con dedupeKey = reminder:<id>
    const inboxA = await listNotifications(db, userAId);
    const matched = inboxA.notifications.filter(
      (n) => n.dedupeKey === reminderDedupeKey(dueA.id, pastIso),
    );
    expect(matched).toHaveLength(1);
    expect(matched[0]?.type).toBe("reminder.due");
    expect(matched[0]?.title).toBe("Aviso vencido A");

    // User B tiene 0 notificaciones (preferencia desactivada), pero su recordatorio quedó marcado sentAt
    const inboxB = await listNotifications(db, userBId);
    expect(
      inboxB.notifications.filter((n) => n.dedupeKey === reminderDedupeKey(dueB.id, pastIso)),
    ).toEqual([]);

    // Filtros pending / sent
    const sentA = await listReminders(db, { userId: userAId }, { status: "sent" });
    expect(sentA.reminders.map((r) => r.id)).toContain(dueA.id);
    const pendingA = await listReminders(db, { userId: userAId }, { status: "pending" });
    expect(pendingA.reminders.map((r) => r.id)).toEqual([futureA.id]);

    // Reprogramar recordatorio enviado al futuro limpia sentAt
    const { reminder: rescheduled } = await updateReminder(
      db,
      { userId: userAId },
      dueA.id,
      { remindAt: "2028-05-01T12:00:00.000Z" },
      {},
      now,
    );
    expect(rescheduled.sentAt).toBeNull();

    // CR91-2: cuando llega la nueva fecha, el worker vuelve a notificar con nuevo dedupeKey
    const laterNow = new Date("2028-05-01T12:05:00.000Z");
    const passRescheduled = await processDueReminders(db, laterNow);
    expect(passRescheduled.notificationsCreated).toBeGreaterThanOrEqual(1);
    const inboxA2 = await listNotifications(db, userAId);
    const matched2 = inboxA2.notifications.filter(
      (n) => n.dedupeKey === reminderDedupeKey(dueA.id, "2028-05-01T12:00:00.000Z"),
    );
    expect(matched2).toHaveLength(1);
  });
});
