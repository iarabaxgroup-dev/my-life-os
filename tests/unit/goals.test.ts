import { describe, expect, it } from "vitest";
import {
  computeGoalProgress,
  createGoalLinkSchema,
  createGoalSchema,
  listGoalsQuerySchema,
  updateGoalSchema,
} from "@/modules/goals";
import { isGoalDetailApiPath, isPrivateApiPath } from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";

const SAMPLE_UUID = "44444444-4444-4444-8444-444444444444";
const LINK_UUID = "55555555-5555-4555-8555-555555555555";

describe("F3-06 · motor de progreso de objetivos, Zod .strict() y guardas /api/v1/goals", () => {
  it("calcula progreso MANUAL acotado y AUTO deduplicando tareas y excluyendo borradas", () => {
    expect(computeGoalProgress("MANUAL", 65, [])).toEqual({
      progress: 65,
      completedCount: 0,
      totalCount: 0,
    });

    // AUTO sin tareas computables devuelve 0
    expect(computeGoalProgress("AUTO", 80, [])).toEqual({
      progress: 0,
      completedCount: 0,
      totalCount: 0,
    });

    // AUTO con deduplicación (t1 aparece 2 veces: enlace directo + proyecto) y exclusión de t4 borrada
    const breakdown = computeGoalProgress("AUTO", 0, [
      { id: "t1", status: "completed", deletedAt: null },
      { id: "t1", status: "completed", deletedAt: null },
      { id: "t2", status: "pending", deletedAt: null },
      { id: "t3", status: "completed", deletedAt: null },
      { id: "t4", status: "pending", deletedAt: new Date("2026-12-31T00:00:00Z") },
    ]);
    expect(breakdown).toEqual({
      progress: 67, // 2 de 3 tareas únicas activas
      completedCount: 2,
      totalCount: 3,
    });
  });

  it("valida esquemas Zod .strict() y protege rutas en route-policy y mutation-guard", () => {
    expect(
      createGoalSchema.safeParse({
        title: "Cerrar Fase 3",
        progressMode: "AUTO",
        targetDate: "2026-12-31",
      }).success,
    ).toBe(true);

    expect(createGoalSchema.safeParse({ title: "Extra", extra: 1 }).success).toBe(false);
    expect(createGoalSchema.safeParse({ title: "Rango", manualProgress: 101 }).success).toBe(false);
    expect(createGoalSchema.safeParse({ title: "Fecha", targetDate: "2026-02-30" }).success).toBe(
      false,
    );
    expect(updateGoalSchema.safeParse({}).success).toBe(false);
    expect(
      createGoalLinkSchema.safeParse({ entityType: "task", entityId: SAMPLE_UUID }).success,
    ).toBe(true);
    expect(
      createGoalLinkSchema.safeParse({ entityType: "habit", entityId: SAMPLE_UUID }).success,
    ).toBe(false);
    expect(listGoalsQuerySchema.safeParse({ nope: "1" }).success).toBe(false);

    expect(isPrivateApiPath("/api/v1/goals")).toBe(true);
    expect(isPrivateApiPath(`/api/v1/goals/${SAMPLE_UUID}`)).toBe(true);
    expect(isPrivateApiPath(`/api/v1/goals/${SAMPLE_UUID}/links`)).toBe(true);
    expect(isPrivateApiPath(`/api/v1/goals/${SAMPLE_UUID}/links/${LINK_UUID}`)).toBe(true);
    expect(isGoalDetailApiPath("/api/v1/goals/bad_id!")).toBe(false);

    expect(isGuardedApiMutation("/api/v1/goals", "POST")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/goals/${SAMPLE_UUID}`, "PATCH")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/goals/${SAMPLE_UUID}`, "DELETE")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/goals/${SAMPLE_UUID}/links`, "POST")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/goals/${SAMPLE_UUID}/links/${LINK_UUID}`, "DELETE")).toBe(
      true,
    );
    expect(isGuardedApiMutation(`/api/v1/goals/${SAMPLE_UUID}`, "GET")).toBe(false);
  });
});
