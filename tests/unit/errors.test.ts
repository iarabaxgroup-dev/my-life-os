import { describe, expect, it } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  toHttpError,
} from "@/core/errors";

describe("toHttpError", () => {
  it.each([
    [new ValidationError(), 400, "VALIDATION_ERROR"],
    [new UnauthenticatedError(), 401, "UNAUTHENTICATED"],
    [new ForbiddenError(), 403, "FORBIDDEN"],
    [new NotFoundError(), 404, "NOT_FOUND"],
    [new ConflictError(), 409, "CONFLICT"],
    [new RateLimitError(30), 429, "RATE_LIMITED"],
  ])("%s → %i", (err, status, code) => {
    const r = toHttpError(err);
    expect(r.status).toBe(status);
    expect(r.body.error.code).toBe(code);
  });

  it("incluye details seguros y Retry-After", () => {
    expect(
      toHttpError(new ValidationError("x", { details: { field: "title" } })).body.error.details,
    ).toEqual({
      field: "title",
    });
    expect(toHttpError(new RateLimitError(30)).headers).toEqual({ "Retry-After": "30" });
  });

  it("los errores desconocidos son 500 genéricos sin stack ni mensaje interno", () => {
    const r = toHttpError(new Error("connect ECONNREFUSED postgresql://u:pw@db"));
    expect(r.status).toBe(500);
    const json = JSON.stringify(r.body);
    expect(json).not.toMatch(/ECONNREFUSED|pw|stack|at /);
    expect(r.body.error).toEqual({ code: "INTERNAL_ERROR", message: "Error interno del servidor" });
    expect(toHttpError("string lanzado").status).toBe(500);
  });
});

describe("ValidationError.fromZod (hallazgo BAJO PR #8)", () => {
  it("solo expone path, code y message, nunca el input", async () => {
    const { z } = await import("zod");
    const { ValidationError, toHttpError } = await import("@/core/errors");
    const r = z
      .object({ email: z.email() })
      .safeParse({ email: "no-es-email-SECRETO" }, { reportInput: true });
    expect(r.success).toBe(false);
    if (r.success) return;
    const err = ValidationError.fromZod(r.error.issues);
    const raw = JSON.stringify(toHttpError(err));
    expect(raw).not.toContain("SECRETO");
    expect(err.details).toEqual([
      { path: ["email"], code: expect.any(String), message: expect.any(String) },
    ]);
  });
});
