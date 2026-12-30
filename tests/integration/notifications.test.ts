import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  createNotificationIfEnabled,
  listNotificationPreferences,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreference,
} from "@/modules/notifications";
import { createTestNotificationForUser } from "@/worker/jobs";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

let db: TestDatabase;
let prisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Notification", "NotificationPreference", "AuditLog", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

async function makeUser(email: string) {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "x",
      displayName: email.split("@")[0]!,
      passwordNormalization: "nfc",
    },
  });
  const space = await prisma.space.create({
    data: { name: `Personal ${email}`, type: "personal", ownerId: user.id },
  });
  await prisma.spaceMember.create({
    data: { spaceId: space.id, userId: user.id, role: "owner" },
  });
  return { user, space };
}

describe("F1-14 · centro de notificaciones e idempotencia del worker (PostgreSQL)", () => {
  it("el worker crea notificaciones idempotentes por dedupeKey y respeta preferencias", async () => {
    const a = await makeUser("worker-a@example.test");

    const first = await createTestNotificationForUser(prisma, {
      email: a.user.email,
      dedupeKey: "worker:test:fixed-1",
      title: "Aviso worker 1",
    });
    expect(first.created).toBe(true);
    expect(first.skippedByPreference).toBe(false);
    expect(first.notificationId).toBeTruthy();

    // Repetir con la misma dedupeKey no duplica fila.
    const dup = await createTestNotificationForUser(prisma, {
      email: a.user.email,
      dedupeKey: "worker:test:fixed-1",
      title: "Aviso worker 1",
    });
    expect(dup.created).toBe(false);
    expect(dup.notificationId).toBe(first.notificationId);

    // Desactivar `system.test` evita crear nuevas notificaciones de ese tipo.
    const updated = await updateNotificationPreference(prisma, a.user.id, {
      type: "system.test",
      enabled: false,
      leadDays: null,
    });
    expect(updated.preference.enabled).toBe(false);

    const skipped = await createTestNotificationForUser(prisma, {
      email: a.user.email,
      dedupeKey: "worker:test:fixed-2",
    });
    expect(skipped.created).toBe(false);
    expect(skipped.skippedByPreference).toBe(true);
    expect(skipped.notificationId).toBeNull();

    const auditCount = await prisma.auditLog.count({
      where: { userId: a.user.id, action: "notification.preference.updated" },
    });
    expect(auditCount).toBe(1);
  });

  it("aislamiento D-022: otro usuario recibe 404 al marcar leída y no ve notificaciones ajenas", async () => {
    const a = await makeUser("iso-a@example.test");
    const b = await makeUser("iso-b@example.test");

    const n1 = await createNotificationIfEnabled(prisma, {
      userId: a.user.id,
      spaceId: a.space.id,
      type: "reminder.due",
      title: "Recordatorio de A",
      body: "Solo para A",
      dedupeKey: "rem:a:1",
    });
    const n2 = await createNotificationIfEnabled(prisma, {
      userId: a.user.id,
      spaceId: a.space.id,
      type: "habits.daily",
      title: "Hábito de A",
      dedupeKey: "hab:a:1",
    });

    const inboxA = await listNotifications(prisma, a.user.id);
    expect(inboxA.notifications).toHaveLength(2);
    expect(inboxA.unreadCount).toBe(2);

    const inboxB = await listNotifications(prisma, b.user.id);
    expect(inboxB.notifications).toHaveLength(0);
    expect(inboxB.unreadCount).toBe(0);

    // B intenta marcar como leída la notificación de A → 404 indistinguible.
    await expect(
      markNotificationRead(prisma, b.user.id, n1.notification!.id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(markNotificationRead(prisma, a.user.id, "no-es-uuid")).rejects.toBeInstanceOf(
      NotFoundError,
    );

    // A marca una como leída (idempotente) y luego todas.
    const readOne = await markNotificationRead(prisma, a.user.id, n1.notification!.id);
    expect(readOne.readAt).not.toBeNull();
    const readAgain = await markNotificationRead(prisma, a.user.id, n1.notification!.id);
    expect(readAgain.readAt).toBe(readOne.readAt);

    const unreadA = await listNotifications(prisma, a.user.id, { unreadOnly: true });
    expect(unreadA.notifications.map((n) => n.id)).toEqual([n2.notification!.id]);
    expect(unreadA.unreadCount).toBe(1);

    const bulk = await markAllNotificationsRead(prisma, a.user.id);
    expect(bulk.updatedCount).toBe(1);

    const afterBulk = await listNotifications(prisma, a.user.id, { unreadOnly: true });
    expect(afterBulk.notifications).toHaveLength(0);
    expect(afterBulk.unreadCount).toBe(0);
  });

  it("preferencias por defecto y rechazo de tipos desconocidos", async () => {
    const a = await makeUser("prefs-a@example.test");
    const defaults = await listNotificationPreferences(prisma, a.user.id);
    expect(defaults.length).toBeGreaterThanOrEqual(5);
    expect(defaults.every((p) => p.enabled)).toBe(true);

    await expect(
      updateNotificationPreference(prisma, a.user.id, {
        type: "fake.type",
        enabled: false,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
