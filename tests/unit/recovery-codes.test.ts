import { describe, expect, it } from "vitest";
import {
  formatRecoveryCode,
  generateRecoveryCodesPlaintext,
  isValidNormalizedRecoveryCode,
  normalizeRecoveryCode,
  RECOVERY_CODE_COUNT,
  RECOVERY_CODE_LENGTH,
} from "@/server/auth/recovery";
import { NO_STORE_PUBLIC_PAGES, PRIVATE_API, edgeDecision } from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";

describe("recovery codes — generación y normalización (F1-07)", () => {
  it("genera 10 códigos únicos con formato XXXXX-XXXXX-XXXXX-XXXXX (100 bits Base32 Crockford)", () => {
    const codes = generateRecoveryCodesPlaintext();
    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(codes).size).toBe(RECOVERY_CODE_COUNT);
    for (const code of codes) {
      expect(code).toMatch(
        /^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/,
      );
      const normalized = normalizeRecoveryCode(code);
      expect(normalized).toHaveLength(RECOVERY_CODE_LENGTH);
      expect(isValidNormalizedRecoveryCode(normalized)).toBe(true);
      expect(formatRecoveryCode(normalized)).toBe(code);
    }
  });

  it("normaliza espacios, guiones y minúsculas de forma equivalente", () => {
    const [code] = generateRecoveryCodesPlaintext(1);
    const canonical = normalizeRecoveryCode(code!);
    const messy = `  ${canonical.slice(0, 4).toLowerCase()} - ${canonical.slice(4, 10).toLowerCase()}   ${canonical.slice(10).toLowerCase()}  `;
    expect(normalizeRecoveryCode(messy)).toBe(canonical);
    expect(isValidNormalizedRecoveryCode(normalizeRecoveryCode(messy))).toBe(true);
  });

  it("rechaza símbolos ambiguos (I, L, O, U) y longitudes incorrectas", () => {
    expect(isValidNormalizedRecoveryCode("IIIIIIIIIIIIIIIIIIII")).toBe(false);
    expect(isValidNormalizedRecoveryCode("LLLLLLLLLLLLLLLLLLLL")).toBe(false);
    expect(isValidNormalizedRecoveryCode("OOOOOOOOOOOOOOOOOOOO")).toBe(false);
    expect(isValidNormalizedRecoveryCode("UUUUUUUUUUUUUUUUUUUU")).toBe(false);
    expect(isValidNormalizedRecoveryCode("ABCDE12345")).toBe(false);
  });

  it("registra /recuperar, /api/v1/auth/recover y /api/v1/auth/recovery-codes en route-policy y mutation-guard", () => {
    expect(edgeDecision("/recuperar", null)).toEqual({ kind: "next" });
    expect(edgeDecision("/api/v1/auth/recover", null)).toEqual({ kind: "next" });
    expect(edgeDecision("/api/v1/auth/recovery-codes", null)).toEqual({
      kind: "deny",
      surface: "api",
    });
    expect(PRIVATE_API.has("/api/v1/auth/recovery-codes")).toBe(true);
    expect(NO_STORE_PUBLIC_PAGES.has("/recuperar")).toBe(true);
    expect(isGuardedApiMutation("/api/v1/auth/recover", "POST")).toBe(true);
    expect(isGuardedApiMutation("/api/v1/auth/recovery-codes", "POST")).toBe(true);
  });
});
