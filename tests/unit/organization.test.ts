import { describe, expect, it } from "vitest";
import {
  createCategorySchema,
  createProjectSchema,
  createTagSchema,
  updateCategorySchema,
  updateProjectSchema,
  updateTagSchema,
} from "@/modules/organization/schema";
import { isPrivateApiPath, SHELL_PAGES } from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";

describe("F3-01 organization schemas", () => {
  it("valida Category y rechaza campos extra (.strict) o color/icono inválidos", () => {
    const ok = createCategorySchema.safeParse({
      module: "tasks",
      name: "Trabajo",
      color: "#10b981",
      icon: "briefcase",
    });
    expect(ok.success).toBe(true);

    expect(createCategorySchema.safeParse({ name: "Trabajo", extra: 1 }).success).toBe(false);
    expect(createCategorySchema.safeParse({ name: "Trabajo", color: "red" }).success).toBe(false);
    expect(createCategorySchema.safeParse({ name: "Trabajo", icon: "BAD ICON!" }).success).toBe(
      false,
    );
    expect(updateCategorySchema.safeParse({}).success).toBe(false);
  });

  it("valida Tag y rechaza vacíos o campos extra", () => {
    expect(createTagSchema.safeParse({ name: "urgente" }).success).toBe(true);
    expect(createTagSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(createTagSchema.safeParse({ name: "ok", foo: "bar" }).success).toBe(false);
    expect(updateTagSchema.safeParse({ name: "prioridad" }).success).toBe(true);
  });

  it("valida Project con dueDate opcional, estados válidos y .strict()", () => {
    const ok = createProjectSchema.safeParse({
      name: "Reforma cocina",
      description: "Presupuestos y obra",
      status: "active",
      color: "#6366f1",
      dueDate: "2027-03-15",
    });
    expect(ok.success).toBe(true);

    expect(createProjectSchema.safeParse({ name: "X", status: "unknown" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "X", dueDate: "not-a-date" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "X", unexpected: true }).success).toBe(false);
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
    expect(updateProjectSchema.safeParse({ dueDate: null }).success).toBe(true);
  });

  it("registra /organizacion y las rutas API F3-01 en route-policy y mutation-guard", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(SHELL_PAGES.has("/organizacion")).toBe(true);

    for (const col of ["/api/v1/categories", "/api/v1/tags", "/api/v1/projects"]) {
      expect(isPrivateApiPath(col)).toBe(true);
      expect(isGuardedApiMutation(col, "POST")).toBe(true);
      expect(isPrivateApiPath(`${col}/${id}`)).toBe(true);
      expect(isGuardedApiMutation(`${col}/${id}`, "PATCH")).toBe(true);
      expect(isGuardedApiMutation(`${col}/${id}`, "DELETE")).toBe(true);
    }
  });
});
