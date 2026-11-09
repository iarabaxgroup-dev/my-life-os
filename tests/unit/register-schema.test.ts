import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError, toHttpError } from "@/core/errors";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { preparePassword } from "@/server/auth/password-policy";
import { parseRegisterInput, passwordSchema } from "@/server/auth/register";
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

  it("el tope de entrada no recorta; el alta devuelve la forma NFC (D-033)", () => {
    const nfd = "cafe\u0301-clave-12";
    const nfc = nfd.normalize("NFC");
    expect(passwordSchema.parse(nfd)).toBe(nfd);
    expect(passwordSchema.parse(`  ${nfc}`)).toBe(`  ${nfc}`);
    expect(
      parseRegisterInput({ email: "a@b.test", password: nfd, displayName: "N" }).password,
    ).toBe(nfc);
    expect(
      parseRegisterInput({ email: "a@b.test", password: " ".repeat(12), displayName: "N" })
        .password,
    ).toBe(" ".repeat(12));
    expect(preparePassword("\uFB01-clave-1234", "nfc")).toBe("\uFB01-clave-1234");
  });

  it.each([
    [{ email: "no-es-correo", password: PW, displayName: "N" }, "email"],
    [{ email: "a@b.test", password: "corta", displayName: "N" }, "password"],
    [{ email: "a@b.test", password: "x".repeat(129), displayName: "N" }, "password"],
    [{ email: "a@b.test", password: PW, displayName: "   " }, "displayName"],
    [{ email: "a@b.test", password: 123, displayName: "N" }, "password"],
    [{ email: "a@b.test", password: PW, displayName: "N", instanceRole: "admin" }, ""],
    [{ email: "a@b.test", password: PW, displayName: "a\u0000b" }, "displayName"],
    [{ email: "a@b.test", password: PW, displayName: "a\u007fb" }, "displayName"],
    [{ email: "a@b.test", password: PW, displayName: "a\u0085b" }, "displayName"],
    [{ email: "a@b.test", password: PW, displayName: "\u200b" }, "displayName"],
    [{ email: "a@b.test", password: PW, displayName: "\u202eevil" }, "displayName"],
    [{ email: "a\u0000@b.test", password: PW, displayName: "N" }, "email"],
    [{ email: "a@b.test\u0007", password: PW, displayName: "N" }, "email"],
    [{ email: "a@b.test", password: `${PW}\u0000`, displayName: "N" }, "password"],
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

describe("readJsonBody", () => {
  it("413 por Content-Length, 413 por bytes reales y 400 con JSON roto", async () => {
    const { readJsonBody } = await import("@/server/http/read-json");
    const { PayloadTooLargeError } = await import("@/core/errors");
    const mk = (body: string, h: Record<string, string> = {}) =>
      new Request("http://x.test/", { method: "POST", body, headers: h });
    await expect(readJsonBody(mk("{}", { "content-length": "20" }), 10)).rejects.toBeInstanceOf(
      PayloadTooLargeError,
    );
    await expect(readJsonBody(mk("{}", { "content-length": "abc" }), 10)).rejects.toBeInstanceOf(
      PayloadTooLargeError,
    );
    const s = new ReadableStream({ start: (c) => (c.enqueue(new Uint8Array(11)), c.close()) });
    await expect(
      readJsonBody(
        new Request("http://x.test/", { method: "POST", body: s, duplex: "half" } as RequestInit),
        10,
      ),
    ).rejects.toBeInstanceOf(PayloadTooLargeError);
    await expect(readJsonBody(mk("{no"), 10)).rejects.toBeInstanceOf(ValidationError);
    expect(await readJsonBody(mk('{"a":1}'), 10)).toEqual({ a: 1 });
  });
});

describe("SetupTokenStore", () => {
  it("compara en tiempo constante y no acepta vacío ni otros tipos", async () => {
    const { SetupTokenStore } = await import("@/server/auth/setup-token");
    const lines: string[] = [];
    const st = new SetupTokenStore((l) => lines.push(l));
    expect(st.matches("")).toBe(false); // sin token generado
    st.ensure();
    const t = lines[0]!.split(": ").at(-1)!;
    expect(Buffer.from(t, "base64url")).toHaveLength(32);
    expect(st.matches(t)).toBe(true);
    for (const bad of ["", t + "x", t.slice(1), 123, null, undefined])
      expect(st.matches(bad)).toBe(false);
    st.consume();
    expect(st.matches(t)).toBe(false);
    st.ensure();
    expect(lines).toHaveLength(1);
    // un proceso nuevo (reinicio) genera otro distinto
    const st2 = new SetupTokenStore((l) => lines.push(l));
    st2.ensure();
    expect(lines[1]).not.toBe(lines[0]);
  });
});
