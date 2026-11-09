import { describe, expect, it } from "vitest";
import { edgeDecision } from "@/server/auth/route-policy";

const TOKEN = "a".repeat(43);

describe("clasificación de rutas (F1-05)", () => {
  it("deja pasar el inicio, el login, el registro, el catálogo y el auth", () => {
    for (const path of ["/", "/login", "/register", "/dev/ui", "/login/"]) {
      expect(edgeDecision(path, null).kind).toBe("next");
      expect(edgeDecision(path, "basura").kind).toBe("next");
    }
    for (const path of ["/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/logout"]) {
      expect(edgeDecision(path, null).kind).toBe("next");
    }
    expect(edgeDecision("/favicon.ico", null).kind).toBe("next");
    expect(edgeDecision("/_next/static/chunk.js", null).kind).toBe("next");
    expect(edgeDecision("/acceso-interno", TOKEN).kind).toBe("next");
  });

  it("sin token con forma válida niega la página y la API, sin mirar el id", () => {
    expect(edgeDecision("/cuenta", null)).toEqual({ kind: "deny", surface: "page" });
    expect(edgeDecision("/cuenta/", "")).toEqual({ kind: "deny", surface: "page" });
    expect(edgeDecision("/Login", TOKEN.slice(0, 10))).toEqual({ kind: "deny", surface: "page" });
    const api = "/api/v1/spaces/01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70";
    expect(edgeDecision(api, null)).toEqual({ kind: "deny", surface: "api" });
    expect(edgeDecision("/api/v1/auth/login/extra", TOKEN)).toEqual({
      kind: "verify",
      surface: "api",
      pathname: "/api/v1/auth/login/extra",
    });
  });

  it("un token con forma válida pide comprobación en Node y no guarda la query", () => {
    expect(edgeDecision("/cuenta", TOKEN)).toEqual({
      kind: "verify",
      surface: "page",
      pathname: "/cuenta",
    });
    expect(edgeDecision("/api/v1/spaces/abc", TOKEN).kind).toBe("verify");
  });
});
