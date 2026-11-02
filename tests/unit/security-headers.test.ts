import { describe, expect, it } from "vitest";
import { buildCsp, securityHeaders } from "@/core/security-headers";

describe("security headers", () => {
  it("CSP de producción no permite eval y bloquea framing/objetos", () => {
    const csp = buildCsp(false);
    expect(csp).not.toContain("unsafe-eval");
    for (const d of [
      "default-src 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ])
      expect(csp).toContain(d);
  });
  it("solo en desarrollo añade unsafe-eval", () => {
    expect(buildCsp(true)).toContain("'unsafe-eval'");
  });
  it("incluye todas las cabeceras", () => {
    expect(securityHeaders(false).map((h) => h.key)).toEqual([
      "Content-Security-Policy",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "X-Frame-Options",
      "Permissions-Policy",
    ]);
  });
});
