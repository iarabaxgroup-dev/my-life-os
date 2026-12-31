import { describe, expect, it } from "vitest";
import {
  computeHabitStats,
  createHabitSchema,
  listHabitsQuerySchema,
  updateHabitSchema,
  upsertHabitLogSchema,
} from "@/modules/habits";
import { isHabitDetailApiPath, isPrivateApiPath } from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";

const SAMPLE_UUID = "33333333-3333-4333-8333-333333333333";

describe("F3-05 · esquemas Zod, motor de rachas y guardas de /api/v1/habits", () => {
  it("calcula rachas deterministas para modo daily (con y sin marca de hoy)", () => {
    const habit = {
      frequency: { kind: "daily" as const },
      targetPerPeriod: 1,
      startDate: "2026-12-01",
    };

    // Racha histórica de 4 días (1..4), pausa día 5, racha actual de 3 días (8, 9, 10)
    const stats = computeHabitStats(
      habit,
      [
        { date: "2026-12-01", value: 1 },
        { date: "2026-12-02", value: 1 },
        { date: "2026-12-03", value: 1 },
        { date: "2026-12-04", value: 1 },
        { date: "2026-12-08", value: 1 },
        { date: "2026-12-09", value: 1 },
        { date: "2026-12-10", value: 1 },
      ],
      "2026-12-10",
    );
    expect(stats.currentStreak).toBe(3);
    expect(stats.bestStreak).toBe(4);
    expect(stats.todayCompleted).toBe(true);
    expect(stats.periodCompleted).toBe(1);
    expect(stats.periodTarget).toBe(1);
    expect(stats.rate30Days).toBe(70); // 7 de 10 días desde startDate

    // Si hoy (día 11) aún no está marcado, la racha activa conserva los 3 días hasta ayer
    const statsPendingToday = computeHabitStats(
      habit,
      [
        { date: "2026-12-08", value: 1 },
        { date: "2026-12-09", value: 1 },
        { date: "2026-12-10", value: 1 },
      ],
      "2026-12-11",
    );
    expect(statsPendingToday.currentStreak).toBe(3);
    expect(statsPendingToday.todayCompleted).toBe(false);
  });

  it("calcula rachas para modo specific_days sin romper racha en días no programados", () => {
    // Lunes(1), Miércoles(3), Viernes(5) — 2026-12-07 es lunes
    const habit = {
      frequency: { kind: "specific_days" as const, days: [1, 3, 5] },
      targetPerPeriod: 2,
      startDate: "2026-12-07",
    };

    const stats = computeHabitStats(
      habit,
      [
        { date: "2026-12-07", value: 2 }, // Lun OK
        { date: "2026-12-09", value: 2 }, // Mié OK
        { date: "2026-12-11", value: 3 }, // Vie OK
        { date: "2026-12-14", value: 2 }, // Lun siguiente OK
      ],
      "2026-12-15", // Martes (no programado)
    );
    expect(stats.currentStreak).toBe(4);
    expect(stats.bestStreak).toBe(4);
    expect(stats.periodCompleted).toBe(1);
    expect(stats.periodTarget).toBe(3);
    expect(stats.rate30Days).toBe(100);
  });

  it("calcula rachas por semanas ISO para modo weekly_count", () => {
    const habit = {
      frequency: { kind: "weekly_count" as const, daysPerWeek: 3 },
      targetPerPeriod: 1,
      startDate: "2026-12-01",
    };

    // Semana 1 (2026-12-07..13): 3 días OK; Semana 2 (2026-12-14..20): 3 días OK; Semana 3 (2026-12-21..27): 1 día
    const stats = computeHabitStats(
      habit,
      [
        { date: "2026-12-07", value: 1 },
        { date: "2026-12-09", value: 1 },
        { date: "2026-12-11", value: 1 },
        { date: "2026-12-14", value: 1 },
        { date: "2026-12-16", value: 1 },
        { date: "2026-12-18", value: 1 },
        { date: "2026-12-21", value: 1 },
      ],
      "2026-12-22",
    );
    expect(stats.currentStreak).toBe(2);
    expect(stats.bestStreak).toBe(2);
    expect(stats.periodCompleted).toBe(1);
    expect(stats.periodTarget).toBe(3);
  });

  it("valida esquemas Zod .strict() y protege rutas en route-policy y mutation-guard", () => {
    expect(
      createHabitSchema.safeParse({
        name: "Meditar",
        frequency: { kind: "weekly_count", daysPerWeek: 4 },
        targetPerPeriod: 1,
      }).success,
    ).toBe(true);

    expect(
      createHabitSchema.safeParse({
        name: "Extra",
        extra: true,
      }).success,
    ).toBe(false);

    expect(
      createHabitSchema.safeParse({
        name: "Días duplicados",
        frequency: { kind: "specific_days", days: [1, 1] },
      }).success,
    ).toBe(false);

    expect(updateHabitSchema.safeParse({}).success).toBe(false);
    expect(upsertHabitLogSchema.safeParse({ date: "2026-02-30", value: 1 }).success).toBe(false);
    expect(upsertHabitLogSchema.safeParse({ date: "2026-12-31", value: -1 }).success).toBe(false);
    expect(listHabitsQuerySchema.safeParse({ nope: "1" }).success).toBe(false);

    expect(isPrivateApiPath("/api/v1/habits")).toBe(true);
    expect(isPrivateApiPath(`/api/v1/habits/${SAMPLE_UUID}`)).toBe(true);
    expect(isPrivateApiPath(`/api/v1/habits/${SAMPLE_UUID}/logs`)).toBe(true);
    expect(isHabitDetailApiPath("/api/v1/habits/bad_id!")).toBe(false);

    expect(isGuardedApiMutation("/api/v1/habits", "POST")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/habits/${SAMPLE_UUID}`, "PATCH")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/habits/${SAMPLE_UUID}`, "DELETE")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/habits/${SAMPLE_UUID}/logs`, "POST")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/habits/${SAMPLE_UUID}/logs`, "GET")).toBe(false);
  });
});
