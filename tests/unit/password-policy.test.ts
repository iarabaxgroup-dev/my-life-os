import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import { DUMMY_PASSWORD_HASH } from "@/server/auth/password";
import {
  PASSWORD_INPUT_MAX,
  PASSWORD_MAX,
  canonicalPassword,
  checkStoredPassword,
  parsePasswordPolicy,
  preparePassword,
  rejectedByAllPolicies,
} from "@/server/auth/password-policy";
import { parseRegisterInput } from "@/server/auth/register";

const nfdUnit = "e\u0301".repeat(65);
const nfcUnit = nfdUnit.normalize("NFC");

function preparePasswordSafe(password: string): unknown {
  try {
    preparePassword(password, "nfc");
  } catch (err) {
    return err;
  }
  return undefined;
}

function details(err: unknown): string {
  expect(err).toBeInstanceOf(ValidationError);
  return JSON.stringify((err as ValidationError).details);
}

describe("política de contraseña (D-033)", () => {
  it("nfc y raw no se mezclan, y no hay trim, casefold ni NFKC", () => {
    const nfd = "cafe\u0301-clave-1234";
    const nfc = nfd.normalize("NFC");
    expect(canonicalPassword(nfd, "nfc")).toBe(nfc);
    expect(canonicalPassword(nfd, "raw")).toBe(nfd);
    expect(canonicalPassword(`  ${nfc}`, "nfc")).toBe(`  ${nfc}`);
    expect(canonicalPassword("ABC-clave-123", "nfc")).toBe("ABC-clave-123");
    // U+FB01 es compatibilidad (NFKC → «fi»), no canónica: NFC no debe tocarla.
    expect(preparePassword("\uFB01-clave-1234", "nfc")).toBe("\uFB01-clave-1234");
  });

  it("el 12–128 se mide tras NFC; el tope de entrada es anterior", () => {
    expect(nfcUnit.length).toBe(65);
    expect(nfdUnit.length).toBe(130);
    expect(preparePassword(nfdUnit, "nfc")).toBe(nfcUnit);
    expect(() => preparePassword(nfdUnit, "raw")).toThrow(ValidationError);
    expect(details(preparePasswordSafe("a".repeat(11)))).toContain("al menos 12");
    expect(details(preparePasswordSafe("a".repeat(129)))).toContain("superar 128");
    expect(details(preparePasswordSafe("a".repeat(11)))).not.toContain("a".repeat(11));
    expect(preparePassword("a".repeat(PASSWORD_MAX), "nfc")).toHaveLength(PASSWORD_MAX);
    expect(preparePassword(" ".repeat(12), "nfc")).toBe(" ".repeat(12));
  });

  it("una marca ausente o inválida no prueba las dos formas", async () => {
    const presented = "cafe\u0301-clave-1234";
    const calls: string[][] = [];
    const verify = async (hash: string, password: string) => {
      calls.push([hash, password]);
      return false;
    };
    for (const policy of [null, undefined, "", "NFKC", "nfc-raw", "both"]) {
      calls.length = 0;
      expect(parsePasswordPolicy(policy)).toBeNull();
      expect(await checkStoredPassword("hash-real", presented, policy, verify)).toBe(false);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.[0]).toBe(DUMMY_PASSWORD_HASH);
      expect(calls[0]?.[1]).not.toBe(presented.normalize("NFC"));
    }
  });

  it("verificar usa una sola cadena y, si falla, no intenta la otra", async () => {
    const nfd = "cafe\u0301-clave-1234";
    const calls: string[] = [];
    const verify = async (_hash: string, password: string) => {
      calls.push(password);
      return password === nfd;
    };
    expect(await checkStoredPassword("h", nfd, "raw", verify)).toBe(true);
    expect(calls).toEqual([nfd]);
    calls.length = 0;
    expect(await checkStoredPassword("h", nfd, "nfc", verify)).toBe(false);
    expect(calls).toEqual([nfd.normalize("NFC")]);
    expect(calls).toHaveLength(1);
  });

  it("el tope de entrada rechaza antes de normalizar a 12–128", () => {
    const huge = "a".repeat(PASSWORD_INPUT_MAX + 1);
    expect(() =>
      parseRegisterInput({ email: "a@b.test", password: huge, displayName: "N" }),
    ).toThrow(ValidationError);
    expect(rejectedByAllPolicies("a".repeat(129))).toBe(true);
    expect(rejectedByAllPolicies(nfdUnit)).toBe(false);
  });
});
