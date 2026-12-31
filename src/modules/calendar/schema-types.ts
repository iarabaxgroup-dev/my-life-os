export const RRULE_FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
export type RRuleFrequency = (typeof RRULE_FREQUENCIES)[number];

export const RRULE_WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type RRuleWeekday = (typeof RRULE_WEEKDAYS)[number];

export interface CalendarEventDto {
  id: string;
  spaceId: string;
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  rrule: string | null;
  exdates: string[];
  timezone: string;
  categoryId: string | null;
  color: string | null;
  taskId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarOccurrenceDto {
  eventId: string;
  occurrenceStartAt: string;
  occurrenceEndAt: string;
  isRecurring: boolean;
  title: string;
  description: string;
  allDay: boolean;
  timezone: string;
  categoryId: string | null;
  color: string | null;
  taskId: string | null;
  rrule: string | null;
}
