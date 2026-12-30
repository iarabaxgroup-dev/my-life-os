import { z } from "zod";
import { ValidationError } from "@/core/errors";

export interface NotificationTypeInfo {
  readonly type: NotificationType;
  readonly label: string;
  readonly description: string;
  readonly defaultLeadDays: number | null;
}

export const NOTIFICATION_TYPE_VALUES = [
  "system.test",
  "reminder.due",
  "finance.subscription",
  "food.expiry",
  "habits.daily",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPE_VALUES)[number];

export const NOTIFICATION_TYPE_CATALOG: readonly NotificationTypeInfo[] = [
  {
    type: "system.test",
    label: "Avisos del sistema",
    description: "Notificaciones de estado y comprobación del worker.",
    defaultLeadDays: null,
  },
  {
    type: "reminder.due",
    label: "Recordatorios y fechas límite",
    description: "Avisos de eventos, tareas y recordatorios próximos.",
    defaultLeadDays: 1,
  },
  {
    type: "finance.subscription",
    label: "Renovaciones y suscripciones",
    description: "Avisos previos a cobros recurrentes o vencimientos.",
    defaultLeadDays: 3,
  },
  {
    type: "food.expiry",
    label: "Caducidad de despensa",
    description: "Avisos cuando un producto está cerca de caducar.",
    defaultLeadDays: 3,
  },
  {
    type: "habits.daily",
    label: "Hábitos del día",
    description: "Resumen de hábitos pendientes durante la jornada.",
    defaultLeadDays: null,
  },
];

export const NOTIFICATION_TYPE_SET: ReadonlySet<string> = new Set(NOTIFICATION_TYPE_VALUES);

export function isNotificationType(value: string): value is NotificationType {
  return NOTIFICATION_TYPE_SET.has(value);
}

export const MAX_NOTIFICATIONS_LIMIT = 100;
export const DEFAULT_NOTIFICATIONS_LIMIT = 50;
export const MAX_LEAD_DAYS = 365;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export const notificationPreferencePatchSchema = z
  .object({
    type: z.enum(NOTIFICATION_TYPE_VALUES),
    enabled: z.boolean(),
    leadDays: z.number().int().min(0).max(MAX_LEAD_DAYS).nullable().optional(),
  })
  .strict();

export type NotificationPreferencePatch = z.infer<typeof notificationPreferencePatchSchema>;

export function parseNotificationPreferencePatch(input: unknown): NotificationPreferencePatch {
  const parsed = notificationPreferencePatchSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError("Preferencia de notificación no válida", {
      details: {
        fields: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    });
  }
  return parsed.data;
}

export interface ListNotificationsQuery {
  unreadOnly: boolean;
  limit: number;
}

export function parseListNotificationsQuery(searchParams: URLSearchParams): ListNotificationsQuery {
  const rawUnread = searchParams.get("unread");
  let unreadOnly = false;
  if (rawUnread !== null && rawUnread !== "") {
    const normalized = rawUnread.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") {
      unreadOnly = true;
    } else if (normalized === "false" || normalized === "0") {
      unreadOnly = false;
    } else {
      throw new ValidationError("El parámetro unread debe ser true o false");
    }
  }

  const rawLimit = searchParams.get("limit");
  let limit = DEFAULT_NOTIFICATIONS_LIMIT;
  if (rawLimit !== null && rawLimit !== "") {
    if (!/^\d{1,3}$/.test(rawLimit.trim())) {
      throw new ValidationError("El parámetro limit debe ser un entero entre 1 y 100");
    }
    const parsed = Number.parseInt(rawLimit.trim(), 10);
    if (parsed < 1 || parsed > MAX_NOTIFICATIONS_LIMIT) {
      throw new ValidationError("El parámetro limit debe ser un entero entre 1 y 100");
    }
    limit = parsed;
  }

  return { unreadOnly, limit };
}
