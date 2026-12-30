import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  revokeSessionsSchema,
  updateProfileSchema,
} from "@/server/auth/account";
import {
  edgeDecision,
  isPrivateApiPath,
  isSessionDetailApiPath,
  PRIVATE_API,
} from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";

const VALID_TOKEN = "a".repeat(43);

describe("F1-08 — rutas, guardias y esquemas estrictos", () => {
  it("registra /auth/me, /auth/password, /auth/sessions y /auth/sessions/:id en PRIVATE_API y mutation-guard", () => {
    const paths = [
      "/api/v1/auth/me",
      "/api/v1/auth/password",
      "/api/v1/auth/sessions",
      "/api/v1/auth/sessions/0193b5a0-1234-7abc-8def-0123456789ab",
    ];
    for (const p of paths) {
      expect(isPrivateApiPath(p)).toBe(true);
      expect(edgeDecision(p, null)).toEqual({ kind: "deny", surface: "api" });
      expect(edgeDecision(p, VALID_TOKEN)).toEqual({ kind: "api", pathname: p });
      expect(isGuardedApiMutation(p, "POST")).toBe(true);
      expect(isGuardedApiMutation(p, "PATCH")).toBe(true);
      expect(isGuardedApiMutation(p, "DELETE")).toBe(true);
      expect(isGuardedApiMutation(p, "GET")).toBe(false);
    }
    expect(PRIVATE_API.has("/api/v1/auth/me")).toBe(true);
    expect(PRIVATE_API.has("/api/v1/auth/password")).toBe(true);
    expect(PRIVATE_API.has("/api/v1/auth/sessions")).toBe(true);
  });

  it("rechaza subrutas, traversal o caracteres inválidos en /api/v1/auth/sessions/:id", () => {
    expect(
      isSessionDetailApiPath("/api/v1/auth/sessions/0193b5a0-1234-7abc-8def-0123456789ab"),
    ).toBe(true);
    expect(isSessionDetailApiPath("/api/v1/auth/sessions/a/b")).toBe(false);
    expect(isSessionDetailApiPath("/api/v1/auth/sessions/..")).toBe(false);
    expect(isSessionDetailApiPath("/api/v1/auth/sessions/not_valid!")).toBe(false);
    expect(isSessionDetailApiPath("/api/v1/auth/sessions/")).toBe(false);
  });

  it("updateProfileSchema aplica strict() contra mass-assignment (bloquea email, role, status, deletedAt)", () => {
    expect(updateProfileSchema.safeParse({ displayName: "  Ana Pérez  " }).success).toBe(true);
    expect(
      updateProfileSchema.safeParse({ displayName: "Ana", email: "otro@ejemplo.com" }).success,
    ).toBe(false);
    expect(
      updateProfileSchema.safeParse({ displayName: "Ana", instanceRole: "admin" }).success,
    ).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: "Ana", status: "disabled" }).success).toBe(
      false,
    );
    expect(updateProfileSchema.safeParse({ displayName: "   " }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: "Ana\u0000" }).success).toBe(false);
  });

  it("changePasswordSchema y revokeSessionsSchema son estrictos", () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "a".repeat(12),
        newPassword: "b".repeat(12),
        extra: true,
      }).success,
    ).toBe(false);
    expect(revokeSessionsSchema.parse({})).toEqual({ scope: "others" });
    expect(revokeSessionsSchema.parse({ scope: "all" })).toEqual({ scope: "all" });
    expect(revokeSessionsSchema.safeParse({ scope: "invalid" }).success).toBe(false);
  });
});
