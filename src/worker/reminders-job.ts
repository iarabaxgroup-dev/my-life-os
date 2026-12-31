import type { PrismaClient } from "@prisma/client";

export const REMINDER_NOTIFICATION_TYPE = "reminder.due";
export const REMINDER_BATCH_LIMIT = 200;

export interface ProcessDueRemindersResult {
  processedCount: number;
  notificationsCreated: number;
  skippedByPreference: number;
}

export function reminderDedupeKey(reminderId: string, remindAt: Date | string): string {
  const ms = typeof remindAt === "string" ? new Date(remindAt).getTime() : remindAt.getTime();
  return `reminder:${reminderId}:${ms}`;
}

function entityTypeLabel(entityType: string): string {
  switch (entityType) {
    case "task":
      return "Recordatorio de tarea";
    case "event":
      return "Recordatorio de evento";
    case "subscription":
      return "Recordatorio de suscripción";
    default:
      return "Recordatorio programado";
  }
}

/**
 * Procesa recordatorios vencidos (`remindAt <= now`, `sentAt IS NULL`, `deletedAt IS NULL`).
 * Por cada recordatorio vencido:
 * - Lo reclama atómicamente en transacción (`sentAt = now` solo si `sentAt IS NULL`).
 * - Crea una notificación idempotente (`dedupeKey = reminder:<id>`) para cada miembro activo
 *   del Space cuya preferencia `reminder.due` no esté deshabilitada.
 * Seguro frente a ejecuciones repetidas o solapadas (`0` duplicados).
 */
export async function processDueReminders(
  db: PrismaClient,
  now: Date = new Date(),
): Promise<ProcessDueRemindersResult> {
  const due = await db.reminder.findMany({
    where: {
      deletedAt: null,
      sentAt: null,
      remindAt: { lte: now },
      space: { deletedAt: null },
    },
    orderBy: [{ remindAt: "asc" }, { id: "asc" }],
    take: REMINDER_BATCH_LIMIT,
    select: {
      id: true,
      spaceId: true,
      entityType: true,
      entityId: true,
      title: true,
      remindAt: true,
      space: {
        select: {
          members: {
            select: {
              userId: true,
              user: {
                select: {
                  status: true,
                  deletedAt: true,
                },
              },
            },
          },
        },
      },
    },
  });

  let processedCount = 0;
  let notificationsCreated = 0;
  let skippedByPreference = 0;

  for (const reminder of due) {
    const activeMemberIds = reminder.space.members
      .filter((m) => m.user.status === "active" && m.user.deletedAt === null)
      .map((m) => m.userId);

    const outcome = await db.$transaction(async (tx) => {
      const claimed = await tx.reminder.updateMany({
        where: {
          id: reminder.id,
          sentAt: null,
          deletedAt: null,
        },
        data: { sentAt: now },
      });

      if (claimed.count === 0) {
        return { claimed: false, created: 0, skipped: 0 };
      }

      if (activeMemberIds.length === 0) {
        return { claimed: true, created: 0, skipped: 0 };
      }

      const disabledPrefs = await tx.notificationPreference.findMany({
        where: {
          userId: { in: activeMemberIds },
          type: REMINDER_NOTIFICATION_TYPE,
          enabled: false,
        },
        select: { userId: true },
      });
      const disabledSet = new Set(disabledPrefs.map((p) => p.userId));

      const eligibleUserIds = activeMemberIds.filter((uid) => !disabledSet.has(uid));
      const skipped = activeMemberIds.length - eligibleUserIds.length;

      if (eligibleUserIds.length === 0) {
        return { claimed: true, created: 0, skipped };
      }

      const dedupeKey = reminderDedupeKey(reminder.id, reminder.remindAt);
      const title = reminder.title.trim().slice(0, 200);
      const body = `${entityTypeLabel(reminder.entityType)}: ${title}`.slice(0, 2000);

      const inserted = await tx.notification.createMany({
        data: eligibleUserIds.map((userId) => ({
          userId,
          spaceId: reminder.spaceId,
          type: REMINDER_NOTIFICATION_TYPE,
          title,
          body,
          entityType: reminder.entityType,
          entityId: reminder.entityId,
          dueAt: reminder.remindAt,
          dedupeKey,
        })),
        skipDuplicates: true,
      });

      return { claimed: true, created: inserted.count, skipped };
    });

    if (outcome.claimed) {
      processedCount += 1;
      notificationsCreated += outcome.created;
      skippedByPreference += outcome.skipped;
    }
  }

  return {
    processedCount,
    notificationsCreated,
    skippedByPreference,
  };
}
