import type {
  CalendarEventDto,
  CalendarOccurrenceDto,
  RRuleFrequency,
  RRuleWeekday,
} from "./schema-types";

export interface ParsedRRule {
  freq: RRuleFrequency;
  interval: number;
  count: number | null;
  until: Date | null;
  byDay: RRuleWeekday[];
}

export const MAX_RRULE_OCCURRENCES = 200;
const MAX_RRULE_ITERATIONS = 1000;
const DAY_MS = 86_400_000;

const INT_RE = /^\d{1,3}$/;
const UNTIL_DATE_RE = /^\d{8}$/;
const UNTIL_UTC_RE = /^\d{8}T\d{6}Z$/;

function parseFrequency(value: string): RRuleFrequency | null {
  switch (value) {
    case "DAILY":
    case "WEEKLY":
    case "MONTHLY":
    case "YEARLY":
      return value;
    default:
      return null;
  }
}

function parseWeekday(value: string): RRuleWeekday | null {
  switch (value) {
    case "MO":
    case "TU":
    case "WE":
    case "TH":
    case "FR":
    case "SA":
    case "SU":
      return value;
    default:
      return null;
  }
}

function weekdayToUtcDay(day: RRuleWeekday): number {
  switch (day) {
    case "SU":
      return 0;
    case "MO":
      return 1;
    case "TU":
      return 2;
    case "WE":
      return 3;
    case "TH":
      return 4;
    case "FR":
      return 5;
    case "SA":
      return 6;
  }
}

function parseUntil(raw: string): Date | null {
  if (UNTIL_DATE_RE.test(raw)) {
    const iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T23:59:59.999Z`;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (UNTIL_UTC_RE.test(raw)) {
    const iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T${raw.slice(9, 11)}:${raw.slice(11, 13)}:${raw.slice(13, 15)}Z`;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Parsea un subconjunto seguro y acotado de RFC 5545 RRULE:
 * `FREQ=DAILY|WEEKLY|MONTHLY|YEARLY`, `INTERVAL=1..365`, `COUNT=1..366`,
 * `UNTIL=YYYYMMDD[THHMMSSZ]`, `BYDAY=MO,TU,...`.
 */
export function parseRRule(raw: string): ParsedRRule | null {
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed || trimmed.length > 256) return null;

  const normalized = trimmed.startsWith("RRULE:") ? trimmed.slice(6) : trimmed;
  const parts = normalized.split(";").filter((p) => p.length > 0);
  if (parts.length === 0 || parts.length > 8) return null;

  const seen = new Set<string>();
  let freq: RRuleFrequency | null = null;
  let interval = 1;
  let count: number | null = null;
  let until: Date | null = null;
  const byDay: RRuleWeekday[] = [];

  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0 || eqIdx === part.length - 1) return null;
    const key = part.slice(0, eqIdx);
    const val = part.slice(eqIdx + 1);
    if (seen.has(key)) return null;
    seen.add(key);

    switch (key) {
      case "FREQ": {
        freq = parseFrequency(val);
        if (!freq) return null;
        break;
      }
      case "INTERVAL": {
        if (!INT_RE.test(val)) return null;
        const n = Number.parseInt(val, 10);
        if (n < 1 || n > 365) return null;
        interval = n;
        break;
      }
      case "COUNT": {
        if (!INT_RE.test(val)) return null;
        const n = Number.parseInt(val, 10);
        if (n < 1 || n > 366) return null;
        count = n;
        break;
      }
      case "UNTIL": {
        until = parseUntil(val);
        if (!until) return null;
        break;
      }
      case "BYDAY": {
        const tokens = val.split(",");
        if (tokens.length === 0 || tokens.length > 7) return null;
        const daySet = new Set<RRuleWeekday>();
        for (const tok of tokens) {
          const parsed = parseWeekday(tok);
          if (!parsed || daySet.has(parsed)) return null;
          daySet.add(parsed);
          byDay.push(parsed);
        }
        break;
      }
      default:
        return null;
    }
  }

  if (!freq) return null;
  if (byDay.length > 0 && freq !== "WEEKLY") return null;
  return { freq, interval, count, until, byDay };
}

function addMonthsUtc(base: Date, months: number): Date {
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth() + months;
  const targetYear = year + Math.floor(month / 12);
  const targetMonth = ((month % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.min(base.getUTCDate(), lastDay);
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      day,
      base.getUTCHours(),
      base.getUTCMinutes(),
      base.getUTCSeconds(),
      base.getUTCMilliseconds(),
    ),
  );
}

function buildOccurrence(
  event: CalendarEventDto,
  occStart: Date,
  durationMs: number,
  isRecurring: boolean,
): CalendarOccurrenceDto {
  return {
    eventId: event.id,
    occurrenceStartAt: occStart.toISOString(),
    occurrenceEndAt: new Date(occStart.getTime() + durationMs).toISOString(),
    isRecurring,
    title: event.title,
    description: event.description,
    allDay: event.allDay,
    timezone: event.timezone,
    categoryId: event.categoryId,
    color: event.color,
    taskId: event.taskId,
    rrule: event.rrule,
  };
}

function isExcluded(
  occStart: Date,
  allDay: boolean,
  exMs: Set<number>,
  exDays: Set<string>,
): boolean {
  if (exMs.has(occStart.getTime())) return true;
  if (allDay && exDays.has(occStart.toISOString().slice(0, 10))) return true;
  return false;
}

/**
 * Expande un evento (único o recurrente por `rrule`) dentro de `[rangeStart, rangeEnd]`
 * de forma determinista y estrictamente acotada (sin bucles infinitos), excluyendo `exdates`.
 */
export function expandEventOccurrences(
  event: CalendarEventDto,
  rangeStart: Date,
  rangeEnd: Date,
  maxOccurrences: number = MAX_RRULE_OCCURRENCES,
): CalendarOccurrenceDto[] {
  const start = new Date(event.startAt);
  const end = new Date(event.endAt);
  const durationMs = Math.max(0, end.getTime() - start.getTime());

  const exMs = new Set<number>();
  const exDays = new Set<string>();
  for (const ex of event.exdates) {
    const d = new Date(ex);
    if (!Number.isNaN(d.getTime())) {
      exMs.add(d.getTime());
      exDays.add(d.toISOString().slice(0, 10));
    }
  }

  if (!event.rrule) {
    if (
      end.getTime() >= rangeStart.getTime() &&
      start.getTime() <= rangeEnd.getTime() &&
      !isExcluded(start, event.allDay, exMs, exDays)
    ) {
      return [buildOccurrence(event, start, durationMs, false)];
    }
    return [];
  }

  const rule = parseRRule(event.rrule);
  if (!rule) return [];

  const hardEndMs = rule.until
    ? Math.min(rangeEnd.getTime(), rule.until.getTime())
    : rangeEnd.getTime();
  if (start.getTime() > hardEndMs) return [];

  const results: CalendarOccurrenceDto[] = [];
  let emittedCount = 0;

  const pushCandidate = (cand: Date): boolean => {
    if (cand.getTime() < start.getTime()) return true;
    if (cand.getTime() > hardEndMs) return false;
    emittedCount += 1;
    if (rule.count !== null && emittedCount > rule.count) return false;
    if (
      cand.getTime() + durationMs >= rangeStart.getTime() &&
      cand.getTime() <= rangeEnd.getTime() &&
      !isExcluded(cand, event.allDay, exMs, exDays)
    ) {
      results.push(buildOccurrence(event, cand, durationMs, true));
      if (results.length >= maxOccurrences) return false;
    }
    return true;
  };

  if (rule.freq === "WEEKLY" && rule.byDay.length > 0) {
    const targetDays = [...rule.byDay].map(weekdayToUtcDay).sort((a, b) => a - b);
    // Inicio de semana UTC (domingo 00:00 preservando la hora de `start`)
    const weekAnchorMs = start.getTime() - start.getUTCDay() * DAY_MS;

    for (let weekIdx = 0; weekIdx < MAX_RRULE_ITERATIONS; weekIdx += 1) {
      const baseWeekMs = weekAnchorMs + weekIdx * rule.interval * 7 * DAY_MS;
      if (baseWeekMs > hardEndMs) break;
      for (const dow of targetDays) {
        const cand = new Date(baseWeekMs + dow * DAY_MS);
        if (!pushCandidate(cand)) return results;
      }
    }
    return results;
  }

  for (let step = 0; step < MAX_RRULE_ITERATIONS; step += 1) {
    let cand: Date;
    switch (rule.freq) {
      case "DAILY":
        cand = new Date(start.getTime() + step * rule.interval * DAY_MS);
        break;
      case "WEEKLY":
        cand = new Date(start.getTime() + step * rule.interval * 7 * DAY_MS);
        break;
      case "MONTHLY":
        cand = addMonthsUtc(start, step * rule.interval);
        break;
      case "YEARLY":
        cand = addMonthsUtc(start, step * rule.interval * 12);
        break;
    }
    if (!pushCandidate(cand)) break;
  }

  return results;
}
