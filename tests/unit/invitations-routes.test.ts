import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/core/errors";
import {
  createInvitationSchema,
  hashInvitationToken,
  newInvitationToken,
  requireAdminRole,
} from "@/server/auth/invitations";
import {
  edgeDecision,
  isAdminInvitationDetailApiPath,
  isPrivateApiPath,
  NO_STORE_PUBLIC_PAGES,
  PRIVATE_API,
} from "@/server/auth/route-policy";
import { isGuardedApiMutation } from "@/server/http/mutation-guard";

const VALID_SESSION = "a".repeat(43);

describe("F1-09 — rutas admin de invitaciones, guardias y esquemas estrictos", () => {
  it("registra /admin/invitations y /admin/invitations/:id en PRIVATE_API y mutation-guard, y /register en NO_STORE_PUBLIC_PAGES", () => {
    const paths = [
      "/api/v1/admin/invitations",
      "/api/v1/admin/invitations/0193b5a0-1234-7abc-8def-0123456789ab",
    ];
    for (const p of paths) {
      expect(isPrivateApiPath(p)).toBe(true);
      expect(edgeDecision(p, null)).toEqual({ kind: "deny", surface: "api" });
      expect(edgeDecision(p, VALID_SESSION)).toEqual({ kind: "api", pathname: p });
      expect(isGuardedApiMutation(p, "POST")).toBe(true);
      expect(isGuardedApiMutation(p, "DELETE")).toBe(true);
      expect(isGuardedApiMutation(p, "GET")).toBe(false);
    }
    expect(PRIVATE_API.has("/api/v1/admin/invitations")).toBe(true);
    expect(NO_STORE_PUBLIC_PAGES.has("/register")).toBe(true);
  });

  it("rechaza subrutas, traversal o caracteres inválidos en /api/v1/admin/invitations/:id", () => {
    expect(
      isAdminInvitationDetailApiPath(
        "/api/v1/admin/invitations/0193b5a0-1234-7abc-8def-0123456789ab",
      ),
    ).toBe(true);
    expect(isAdminInvitationDetailApiPath("/api/v1/admin/invitations/a/b")).toBe(false);
    expect(isAdminInvitationDetailApiPath("/api/v1/admin/invitations/..")).toBe(false);
    expect(isAdminInvitationDetailApiPath("/api/v1/admin/invitations/bad_id!")).toBe(false);
    expect(isAdminInvitationDetailApiPath("/api/v1/admin/invitations/")).toBe(false);
  });

  it("createInvitationSchema aplica strict(), normaliza correo y bloquea roles fuera de user|admin", () => {
    const okDefault = createInvitationSchema.safeParse({ email: "  Invitado@Ejemplo.COM " });
    expect(okDefault.success).toBe(true);
    if (okDefault.success) {
      expect(okDefault.data.email).toBe("invitado@ejemplo.com");
      expect(okDefault.data.role).toBe("user");
      expect(okDefault.data.expiresInDays).toBe(7);
    }

    expect(
      createInvitationSchema.safeParse({ email: "a@ejemplo.com", role: "admin" }).success,
    ).toBe(true);
    expect(
      createInvitationSchema.safeParse({ email: "a@ejemplo.com", role: "owner" }).success,
    ).toBe(false);
    expect(
      createInvitationSchema.safeParse({ email: "a@ejemplo.com", role: "superadmin" }).success,
    ).toBe(false);
    expect(createInvitationSchema.safeParse({ email: "a@ejemplo.com", extra: true }).success).toBe(
      false,
    );
    expect(
      createInvitationSchema.safeParse({ email: "a@ejemplo.com", expiresInDays: 0 }).success,
    ).toBe(false);
    expect(
      createInvitationSchema.safeParse({ email: "a@ejemplo.com", expiresInDays: 31 }).success,
    ).toBe(false);
  });

  it("genera tokens CSPRNG de 256 bits (43 chars base64url) y hash SHA-256 hex de 64 chars", () => {
    const t1 = newInvitationToken();
    const t2 = newInvitationToken();
    expect(t1).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(t2).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(t1).not.toBe(t2);
    const h = hashInvitationToken(t1);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain(t1);
  });

  it("requireAdminRole permite solo admin y rechaza user con ForbiddenError", () => {
    expect(() => requireAdminRole({ instanceRole: "admin" })).not.toThrow();
    expect(() => requireAdminRole({ instanceRole: "user" })).toThrow(ForbiddenError);
  });
});
