import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError, toHttpError } from "@/core/errors";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { parseRegisterInput } from "@/server/auth/register";
import { assertSameOrigin } from "@/server/http/same-origin";

const PW = "fake-test-pass-0123"; // valor de prueba, no es un secreto

describe("validación del registro (F1-03)", () => {
  it("normaliza el correo (trim + minúsculas) y el nombre", () => {
    const r = parseRegisterInput({
      email: "  Nacho@Example.TEST ",
      password: PW,
      displayName: " N ",
    });
    expect(r).toEqual({ email: "nacho@example.test", password: PW, displayName: "N" });
  });

  it.each([
    [{ email: "no-es-correo", password: PW, displayName: "N" }, "email"],
    [{ email: "a@b.test", password: "corta", displayName: "N" }, "password"],
    [{ email: "a@b.test", password: "x".repeat(129), displayName: "N" }, "password"],
    [{ email: "a@b.test", password: PW, displayName: "   " }, "displayName"],
    [{ email: "a@b.test", password: 123, displayName: "N" }, "password"],
    [{ email: "a@b.test", password: PW, displayName: "N", instanceRole: "admin" }, ""],
  ])("rechaza %j con 400 sin devolver la contraseña", (input, field) => {
    let err: unknown;
    try {
      parseRegisterInput(input);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ValidationError);
    const { status, body } = toHttpError(err);
    expect(status).toBe(400);
    const json = JSON.stringify(body);
    if (field) expect(json).toContain(`"${field}"`);
    expect(json).not.toContain(PW);
    expect(json).not.toContain("corta");
    expect(json).not.toContain("xxxxxxxx");
  });
});

describe("hash de contraseñas", () => {
  it("usa Argon2id con m=19456, t=2, p=1 y verifica", async () => {
    const h = await hashPassword(PW);
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(h).not.toContain(PW);
    expect(await verifyPassword(h, PW)).toBe(true);
    expect(await verifyPassword(h, PW + "x")).toBe(false);
    expect(await verifyPassword("no-es-un-hash", PW)).toBe(false);
  });
});

describe("assertSameOrigin", () => {
  const APP = "http://127.0.0.1:3000";
  const ok = { origin: APP, "x-requested-with": "myos" };
  it("acepta mismo origen con la cabecera", () => {
    expect(() => assertSameOrigin(new Headers(ok), APP)).not.toThrow();
  });
  it.each([
    {},
    { origin: APP },
    { "x-requested-with": "myos" },
    { origin: "http://evil.test", "x-requested-with": "myos" },
    { origin: APP, "x-requested-with": "otro" },
  ])("rechaza %j con 403", (h) => {
    expect(() => assertSameOrigin(new Headers(h as Record<string, string>), APP)).toThrow(
      ForbiddenError,
    );
  });
});
