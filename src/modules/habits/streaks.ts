import type { HabitFrequency, HabitStatsDto } from "./schema-types";

export interface StreakHabitConfig {
  frequency: HabitFrequency;
  targetPerPeriod: number;
  startDate: string;
}

export interface StreakLogInput {
  date: string;
  value: number;
}

const DAY_MS = 86_400_000;

export function formatUtcDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function parseUtcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function addDays(dateStr: string, delta: number): string {
  return formatUtcDate(new Date(parseUtcDate(dateStr).getTime() + delta * DAY_MS));
}

/** Día de la semana ISO: 1 = Lunes .. 7 = Domingo. */
export function isoWeekday(dateStr: string): number {
  const dow = parseUtcDate(dateStr).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** Fecha YYYY-MM-DD del lunes de la semana ISO que contiene `dateStr`. */
export function isoWeekMonday(dateStr: string): string {
  return addDays(dateStr, -(isoWeekday(dateStr) - 1));
}

function diffDays(fromStr: string, toStr: string): number {
  return Math.round((parseUtcDate(toStr).getTime() - parseUtcDate(fromStr).getTime()) / DAY_MS);
}

/**
 * Motor puro y determinista de rachas y estadísticas para los 3 modos de frecuencia:
 * - `daily`: días consecutivos cumplidos (`value >= targetPerPeriod`).
 * - `specific_days`: días programados (1=Lun..7=Dom) consecutivos cumplidos; días no programados no rompen racha.
 * - `weekly_count`: semanas ISO (Lun..Dom) consecutivas con `>= daysPerWeek` días cumplidos.
 */
export function computeHabitStats(
  habit: StreakHabitConfig,
  logs: readonly StreakLogInput[],
  todayStr: string,
): HabitStatsDto {
  const valueByDate = new Map<string, number>();
  for (const log of logs) {
    if (log.date >= habit.startDate && log.date <= todayStr) {
      valueByDate.set(log.date, log.value);
    }
  }

  const completedDates = new Set<string>();
  for (const [d, v] of valueByDate.entries()) {
    if (v >= habit.targetPerPeriod) completedDates.add(d);
  }

  const todayValue = valueByDate.get(todayStr) ?? 0;
  const todayCompleted = todayValue >= habit.targetPerPeriod;

  // Ventana de últimos 30 días (acotada a startDate)
  const thirtyAgo = addDays(todayStr, -29);
  const windowStart = habit.startDate > thirtyAgo ? habit.startDate : thirtyAgo;

  if (habit.frequency.kind === "daily") {
    let currentStreak = 0;
    let cursor = completedDates.has(todayStr) ? todayStr : addDays(todayStr, -1);
    while (cursor >= habit.startDate && completedDates.has(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    }

    const sorted = [...completedDates].sort();
    let bestStreak = 0;
    let run = 0;
    let prev: string | null = null;
    for (const d of sorted) {
      if (prev !== null && diffDays(prev, d) === 1) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > bestStreak) bestStreak = run;
      prev = d;
    }

    let scheduled30 = 0;
    let completed30 = 0;
    if (windowStart <= todayStr) {
      const span = diffDays(windowStart, todayStr) + 1;
      scheduled30 = span;
      for (let i = 0; i < span; i += 1) {
        if (completedDates.has(addDays(windowStart, i))) completed30 += 1;
      }
    }
    const rate30Days = scheduled30 > 0 ? Math.round((completed30 / scheduled30) * 100) : 0;

    return {
      currentStreak,
      bestStreak,
      periodCompleted: todayCompleted ? 1 : 0,
      periodTarget: 1,
      rate30Days,
      todayValue,
      todayCompleted,
    };
  }

  if (habit.frequency.kind === "specific_days") {
    const allowedDays = new Set(habit.frequency.days);

    // Construimos la lista ordenada de días programados en [startDate, todayStr] (acotada a 730 días)
    const earliest = addDays(todayStr, -729);
    const scanStart = habit.startDate > earliest ? habit.startDate : earliest;
    const scheduled: string[] = [];
    if (scanStart <= todayStr) {
      const span = diffDays(scanStart, todayStr) + 1;
      for (let i = 0; i < span; i += 1) {
        const d = addDays(scanStart, i);
        if (allowedDays.has(isoWeekday(d))) scheduled.push(d);
      }
    }

    let bestStreak = 0;
    let run = 0;
    for (const d of scheduled) {
      if (completedDates.has(d)) {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else {
        run = 0;
      }
    }

    let currentStreak = 0;
    let idx = scheduled.length - 1;
    // Si hoy es un día programado y aún no está marcado, la racha activa se evalúa desde el programado anterior
    if (idx >= 0 && scheduled.at(idx) === todayStr && !completedDates.has(todayStr)) {
      idx -= 1;
    }
    while (idx >= 0 && completedDates.has(scheduled.at(idx) ?? "")) {
      currentStreak += 1;
      idx -= 1;
    }

    // Periodo = semana ISO actual
    const weekMon = isoWeekMonday(todayStr);
    let periodCompleted = 0;
    for (let i = 0; i < 7; i += 1) {
      const d = addDays(weekMon, i);
      if (allowedDays.has(isoWeekday(d)) && completedDates.has(d)) {
        periodCompleted += 1;
      }
    }

    let scheduled30 = 0;
    let completed30 = 0;
    if (windowStart <= todayStr) {
      const span = diffDays(windowStart, todayStr) + 1;
      for (let i = 0; i < span; i += 1) {
        const d = addDays(windowStart, i);
        if (allowedDays.has(isoWeekday(d))) {
          scheduled30 += 1;
          if (completedDates.has(d)) completed30 += 1;
        }
      }
    }
    const rate30Days = scheduled30 > 0 ? Math.round((completed30 / scheduled30) * 100) : 0;

    return {
      currentStreak,
      bestStreak,
      periodCompleted,
      periodTarget: habit.frequency.days.length,
      rate30Days,
      todayValue,
      todayCompleted,
    };
  }

  // weekly_count
  const targetDaysPerWeek = habit.frequency.daysPerWeek;
  const countsByWeek = new Map<string, number>();
  for (const d of completedDates) {
    const mon = isoWeekMonday(d);
    countsByWeek.set(mon, (countsByWeek.get(mon) ?? 0) + 1);
  }

  const currentWeekMon = isoWeekMonday(todayStr);
  const startWeekMon = isoWeekMonday(habit.startDate);
  const periodCompleted = countsByWeek.get(currentWeekMon) ?? 0;

  let currentStreak = 0;
  let weekCursor =
    periodCompleted >= targetDaysPerWeek ? currentWeekMon : addDays(currentWeekMon, -7);
  while (weekCursor >= startWeekMon && (countsByWeek.get(weekCursor) ?? 0) >= targetDaysPerWeek) {
    currentStreak += 1;
    weekCursor = addDays(weekCursor, -7);
  }

  const metWeeks = [...countsByWeek.entries()]
    .filter(([, cnt]) => cnt >= targetDaysPerWeek)
    .map(([w]) => w)
    .sort();
  let bestStreak = 0;
  let weekRun = 0;
  let prevWeek: string | null = null;
  for (const w of metWeeks) {
    if (prevWeek !== null && diffDays(prevWeek, w) === 7) {
      weekRun += 1;
    } else {
      weekRun = 1;
    }
    if (weekRun > bestStreak) bestStreak = weekRun;
    prevWeek = w;
  }

  let completed30 = 0;
  let span30 = 0;
  if (windowStart <= todayStr) {
    span30 = diffDays(windowStart, todayStr) + 1;
    for (let i = 0; i < span30; i += 1) {
      if (completedDates.has(addDays(windowStart, i))) completed30 += 1;
    }
  }
  const expected30 = span30 > 0 ? Math.max(1, Math.round((span30 / 7) * targetDaysPerWeek)) : 0;
  const rate30Days =
    expected30 > 0 ? Math.min(100, Math.round((completed30 / expected30) * 100)) : 0;

  return {
    currentStreak,
    bestStreak,
    periodCompleted,
    periodTarget: targetDaysPerWeek,
    rate30Days,
    todayValue,
    todayCompleted,
  };
}
