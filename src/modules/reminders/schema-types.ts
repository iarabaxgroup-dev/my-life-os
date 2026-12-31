export const REMINDER_ENTITY_TYPES = ["task", "event", "subscription", "custom"] as const;
export type ReminderEntityType = (typeof REMINDER_ENTITY_TYPES)[number];

export const REMINDER_STATUS_FILTERS = ["pending", "sent"] as const;
export type ReminderStatusFilter = (typeof REMINDER_STATUS_FILTERS)[number];

export interface ReminderDto {
  id: string;
  spaceId: string;
  entityType: ReminderEntityType;
  entityId: string | null;
  title: string;
  remindAt: string;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}
