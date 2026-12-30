import type { Notification, PrismaClient } from "@prisma/client";
import { NotFoundError, ValidationError } from "@/core/errors";
import {
  DEFAULT_NOTIFICATIONS_LIMIT,
  MAX_NOTIFICATIONS_LIMIT,
  NOTIFICATION_TYPE_CATALOG,
  isNotificationType,
  isUuid,
  parseNotificationPreferencePatch,
  type NotificationType,
} from "./schema";

export interface NotificationView {
  id: string;
  spaceId: string;
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  dueAt: string | null;
  readAt: string | null;
  dedupeKey: string;
  createdAt: string;
}

export interface NotificationPreferenceView {
  type: NotificationType;
  label: string;
  description: string;
  enabled: boolean;
  leadDays: number | null;
}

export interface NotificationInbox {
  notifications: NotificationView[];
  unreadCount: number;
}

function toView(row: Notification): NotificationView {
  return {
    id: row.id,
    spaceId: row.spaceId,
    type: row.type,
    title: row.title,
    body: row.body,
    entityType: row.entityType,
    entityId: row.entityId,
    dueAt: row.dueAt ? row.dueAt.toISOString() : null,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    dedupeKey: row.dedupeKey,
    createdAt: row.createdAt.toISOString(),
  };
}

function activeSpaceFilter(userId: string) {
  return {
    deletedAt: null,
    members: { some: { userId } },
  };
}

/**
 * Lista las notificaciones del usuario en sus espacios activos (D-022).
 * Devuelve también el contador total de no leídas con el mismo ámbito.
 */
export async function listNotifications(
  db: PrismaClient,
  userId: string,
  options: { unreadOnly?: boolean; limit?: number } = {},
): Promise<NotificationInbox> {
  const limit = Math.min(
    Math.max(options.limit ?? DEFAULT_NOTIFICATIONS_LIMIT, 1),
    MAX_NOTIFICATIONS_LIMIT,
  );
  const baseWhere = {
    userId,
    space: activeSpaceFilter(userId),
  };

  const [rows, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: options.unreadOnly ? { ...baseWhere, readAt: null } : baseWhere,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
    }),
    db.notification.count({
      where: { ...baseWhere, readAt: null },
    }),
  ]);

  return {
    notifications: rows.map(toView),
    unreadCount,
  };
}

/**
 * Marca una notificación como leída (idempotente).
 * Si no existe, pertenece a otro usuario o el espacio ya no es accesible → 404 (D-022).
 */
export async function markNotificationRead(
  db: PrismaClient,
  userId: string,
  notificationId: string,
  now: Date = new Date(),
): Promise<NotificationView> {
  if (!isUuid(notificationId)) {
    throw new NotFoundError("Notificación no encontrada");
  }

  const row = await db.$transaction(async (tx) => {
    const existing = await tx.notification.findFirst({
      where: {
        id: notificationId,
        userId,
        space: activeSpaceFilter(userId),
      },
    });
    if (!existing) {
      throw new NotFoundError("Notificación no encontrada");
    }
    if (existing.readAt !== null) {
      return existing;
    }
    return tx.notification.update({
      where: { id: existing.id },
      data: { readAt: now },
    });
  });

  return toView(row);
}

/** Marca todas las notificaciones no leídas del usuario en espacios activos como leídas. */
export async function markAllNotificationsRead(
  db: PrismaClient,
  userId: string,
  now: Date = new Date(),
): Promise<{ updatedCount: number }> {
  const result = await db.notification.updateMany({
    where: {
      userId,
      readAt: null,
      space: activeSpaceFilter(userId),
    },
    data: { readAt: now },
  });
  return { updatedCount: result.count };
}

/** Lista las preferencias de notificación del usuario combinadas con el catálogo base. */
export async function listNotificationPreferences(
  db: PrismaClient,
  userId: string,
): Promise<NotificationPreferenceView[]> {
  const saved = await db.notificationPreference.findMany({
    where: { userId },
  });
  const byType = new Map(saved.map((row) => [row.type, row]));

  return NOTIFICATION_TYPE_CATALOG.map((item) => {
    const row = byType.get(item.type);
    return {
      type: item.type,
      label: item.label,
      description: item.description,
      enabled: row ? row.enabled : true,
      leadDays: row ? row.leadDays : item.defaultLeadDays,
    };
  });
}

/** Actualiza (upsert) una preferencia de notificación del usuario y registra AuditLog. */
export async function updateNotificationPreference(
  db: PrismaClient,
  userId: string,
  rawInput: unknown,
  auditMeta: { ip?: string | null } = {},
): Promise<{
  preference: NotificationPreferenceView;
  preferences: NotificationPreferenceView[];
}> {
  const input = parseNotificationPreferencePatch(rawInput);
  const catalogItem = NOTIFICATION_TYPE_CATALOG.find((item) => item.type === input.type);
  if (!catalogItem) {
    throw new ValidationError("Tipo de notificación desconocido");
  }

  const nextLeadDays = input.leadDays === undefined ? catalogItem.defaultLeadDays : input.leadDays;

  await db.$transaction(async (tx) => {
    await tx.notificationPreference.upsert({
      where: { userId_type: { userId, type: input.type } },
      create: {
        userId,
        type: input.type,
        enabled: input.enabled,
        leadDays: nextLeadDays,
      },
      update: {
        enabled: input.enabled,
        ...(input.leadDays !== undefined ? { leadDays: input.leadDays } : {}),
      },
    });

    await tx.auditLog.create({
      data: {
        userId,
        action: "notification.preference.updated",
        entityType: "NotificationPreference",
        metadata: {
          type: input.type,
          enabled: input.enabled,
          leadDays: nextLeadDays,
        },
        ip: auditMeta.ip ?? null,
      },
    });
  });

  const preferences = await listNotificationPreferences(db, userId);
  const preference = preferences.find((p) => p.type === input.type)!;
  return { preference, preferences };
}

export interface CreateNotificationInput {
  userId: string;
  spaceId: string;
  type: NotificationType;
  title: string;
  body?: string;
  dedupeKey: string;
  entityType?: string | null;
  entityId?: string | null;
  dueAt?: Date | null;
}

/**
 * Crea una notificación idempotente (clave única `userId + dedupeKey`) respetando
 * `NotificationPreference`. Verifica pertenencia activa al Space (D-022).
 */
export async function createNotificationIfEnabled(
  db: PrismaClient,
  input: CreateNotificationInput,
): Promise<{
  created: boolean;
  skippedByPreference: boolean;
  notification: NotificationView | null;
}> {
  if (!isNotificationType(input.type)) {
    throw new ValidationError("Tipo de notificación no válido");
  }
  const title = input.title.trim();
  const dedupeKey = input.dedupeKey.trim();
  if (!title || title.length > 200) {
    throw new ValidationError("El título de la notificación no es válido");
  }
  if (!dedupeKey || dedupeKey.length > 200) {
    throw new ValidationError("La clave dedupeKey no es válida");
  }

  const space = await db.space.findFirst({
    where: {
      id: input.spaceId,
      deletedAt: null,
      members: { some: { userId: input.userId } },
    },
    select: { id: true },
  });
  if (!space) {
    throw new NotFoundError("Espacio no encontrado");
  }

  const pref = await db.notificationPreference.findUnique({
    where: { userId_type: { userId: input.userId, type: input.type } },
    select: { enabled: true },
  });
  if (pref && !pref.enabled) {
    return { created: false, skippedByPreference: true, notification: null };
  }

  const inserted = await db.notification.createMany({
    data: [
      {
        userId: input.userId,
        spaceId: input.spaceId,
        type: input.type,
        title,
        body: (input.body ?? "").trim().slice(0, 2000),
        dedupeKey,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        dueAt: input.dueAt ?? null,
      },
    ],
    skipDuplicates: true,
  });

  const row = await db.notification.findUnique({
    where: { userId_dedupeKey: { userId: input.userId, dedupeKey } },
  });

  return {
    created: inserted.count === 1,
    skippedByPreference: false,
    notification: row ? toView(row) : null,
  };
}
