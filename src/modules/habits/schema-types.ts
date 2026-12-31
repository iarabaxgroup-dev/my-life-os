export const HABIT_FREQUENCY_KINDS = ["daily", "weekly_count", "specific_days"] as const;
export type HabitFrequencyKind = (typeof HABIT_FREQUENCY_KINDS)[number];

export type HabitFrequency =
  | { kind: "daily" }
  | { kind: "weekly_count"; daysPerWeek: number }
  | { kind: "specific_days"; days: number[] };

export interface HabitLogDto {
  id: string;
  habitId: string;
  date: string;
  value: number;
  createdAt: string;
  updatedAt: string;
}

export interface HabitStatsDto {
  currentStreak: number;
  bestStreak: number;
  periodCompleted: number;
  periodTarget: number;
  rate30Days: number;
  todayValue: number;
  todayCompleted: boolean;
}

export interface HabitDto {
  id: string;
  spaceId: string;
  name: string;
  description: string;
  frequency: HabitFrequency;
  targetPerPeriod: number;
  startDate: string;
  categoryId: string | null;
  color: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  stats: HabitStatsDto;
  recentLogs: HabitLogDto[];
}
