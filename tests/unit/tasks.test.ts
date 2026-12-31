import { describe, expect, it } from "vitest";
import { createTaskSchema, listTasksQuerySchema, updateTaskSchema } from "@/modules/tasks/schema";
import { isPrivateApiPath } from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";

describe("F3-02 tasks schemas & route policy", () => {
  it("valida createTaskSchema y rechaza campos extra (.strict) o prioridad fuera de 1..4", () => {
    expect(
      createTaskSchema.safeParse({
        title: "Preparar sprint",
        description: "Revisar backlog",
        status: "in_progress",
        priority: 1,
        dueAt: "2027-05-01",
      }).success,
    ).toBe(true);

    expect(createTaskSchema.safeParse({ title: "  " }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "Ok", priority: 0 }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "Ok", priority: 5 }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "Ok", status: "done" }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "Ok", extra: true }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: "Ok", dueAt: "invalid" }).success).toBe(false);
  });

  it("valida updateTaskSchema y rechaza patch vacío o campos extra", () => {
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(updateTaskSchema.safeParse({ status: "completed" }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ parentId: null, dueAt: null }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ status: "completed", unknown: 1 }).success).toBe(false);
  });

  it("valida listTasksQuerySchema con filtros permitidos y parentId='root'", () => {
    expect(
      listTasksQuerySchema.safeParse({
        status: "pending",
        priority: "2",
        parentId: "root",
        q: "factura",
      }).success,
    ).toBe(true);
    expect(listTasksQuerySchema.safeParse({ priority: "9" }).success).toBe(false);
    expect(listTasksQuerySchema.safeParse({ bogus: "1" }).success).toBe(false);
  });

  it("registra /api/v1/tasks y /api/v1/tasks/:id en route-policy y mutation-guard", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(isPrivateApiPath("/api/v1/tasks")).toBe(true);
    expect(isGuardedApiMutation("/api/v1/tasks", "POST")).toBe(true);
    expect(isPrivateApiPath(`/api/v1/tasks/${id}`)).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/tasks/${id}`, "PATCH")).toBe(true);
    expect(isGuardedApiMutation(`/api/v1/tasks/${id}`, "DELETE")).toBe(true);
  });
});
