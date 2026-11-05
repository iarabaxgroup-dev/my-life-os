import { describe, expect, it } from "vitest";
import { ConflictError } from "@/core/errors";
import { isRestrictViolation, rethrowDbError } from "@/server/db/map-db-error";

describe("error 23001", () => {
  it("reconoce el código directo y el P2010 de Prisma", () => {
    expect(isRestrictViolation({ code: "23001" })).toBe(true);
    expect(isRestrictViolation({ code: "P2010", meta: { code: "23001" } })).toBe(true);
    expect(isRestrictViolation(new Error("update or delete on table violates 23001"))).toBe(true);
    expect(isRestrictViolation({ code: "23505" })).toBe(false);
  });

  it("lo traduce a 409 sin el código interno", () => {
    expect(() => rethrowDbError({ code: "23001" })).toThrow(ConflictError);
    try {
      rethrowDbError({ code: "P2010", meta: { code: "23001" } });
    } catch (err) {
      expect(err).toBeInstanceOf(ConflictError);
      expect((err as Error).message).not.toContain("23001");
    }
  });
});
