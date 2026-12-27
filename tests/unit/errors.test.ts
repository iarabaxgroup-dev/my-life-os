import { describe, expect, it } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  RequestTimeoutError,
  RateLimitError,
  RESTRICT_CONFLICT_MESSAGE,
  UnauthenticatedError,
  UnsupportedMediaTypeError,
  ValidationError,
  toHttpError,
} from "@/core/errors";

describe("toHttpError", () => {
  it.each([
    [new ValidationError(), 400, "VALIDATION_ERROR"],
    [new UnauthenticatedError(), 401, "UNAUTHENTICATED"],
    [new ForbiddenError(), 403, "FORBIDDEN"],
    [new NotFoundError(), 404, "NOT_FOUND"],
    [new RequestTimeoutError(), 408, "REQUEST_TIMEOUT"],
    [new ConflictError(), 409, "CONFLICT"],
    [new PayloadTooLargeError(), 413, "PAYLOAD_TOO_LARGE"],
    [new UnsupportedMediaTypeError(), 415, "UNSUPPORTED_MEDIA_TYPE"],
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

  it("el 23001 de Postgres es 409 sin el error en bruto (D-029)", () => {
    const prismaLike = new Error(
      'Foreign key violation on "Space_ownerId_fkey". code: "23001" restrict_violation',
    );
    const http = toHttpError(prismaLike);
    expect(http.status).toBe(409);
    expect(http.body.error).toEqual({ code: "CONFLICT", message: RESTRICT_CONFLICT_MESSAGE });
    expect(JSON.stringify(http.body)).not.toMatch(/23001|Space_ownerId|restrict_violation/);
    const wrapped = new Error("wrapper");
    (wrapped as Error & { cause?: unknown }).cause = { code: "23001" };
    expect(toHttpError(wrapped).status).toBe(409);
    expect(toHttpError(new Error("el ticket 23001 no es un SQLSTATE")).status).toBe(500);
    const p2010 = Object.assign(new Error('raw query failed message: "update or delete"'), {
      code: "P2010",
      meta: { code: "23001", message: 'violates "User_secret_fkey"' },
    });
    const limited = toHttpError(p2010);
    expect(limited.status).toBe(409);
    expect(limited.body.error).toEqual({ code: "CONFLICT", message: RESTRICT_CONFLICT_MESSAGE });
    expect(JSON.stringify(limited.body)).not.toMatch(/23001|P2010|User_secret|violates/);
    const other = Object.assign(new Error('duplicate code: "23001" in the text only'), {
      code: "P2010",
      meta: { code: "23505", message: "duplicate SECRET-23505" },
    });
    const notRestrict = toHttpError(other);
    expect(notRestrict.status).toBe(500);
    expect(JSON.stringify(notRestrict.body)).not.toMatch(/23505|SECRET|23001|duplicate/);
    expect(toHttpError(Object.assign(new Error("sin meta"), { code: "P2010" })).status).toBe(500);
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
