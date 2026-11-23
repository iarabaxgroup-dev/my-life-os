import { describe, expect, it } from "vitest";
import { baseSecurityHeaders, buildCsp, generateNonce } from "@/core/security-headers";

const NONCE = "abcdefghijklmnopqrstuv";

function directive(csp: string, name: string): string {
  const found = csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `) || part === name);
  expect(found, name).toBeTruthy();
  return found ?? "";
}

describe("security headers", () => {
  it("CSP de producción no permite eval ni unsafe-inline y bloquea framing/objetos", () => {
    const csp = buildCsp(false, NONCE);
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("*");
    const script = directive(csp, "script-src");
    expect(script).toBe(`script-src 'self' 'nonce-${NONCE}'`);
    expect(script).not.toContain("unsafe-inline");
    expect(directive(csp, "style-src")).toBe("style-src 'self' 'unsafe-inline'");
    for (const d of [
      "default-src 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self'",
    ])
      expect(csp).toContain(d);
  });

  it("solo en desarrollo añade unsafe-eval y ws", () => {
    const csp = buildCsp(true, NONCE);
    expect(directive(csp, "script-src")).toBe(`script-src 'self' 'nonce-${NONCE}' 'unsafe-eval'`);
    expect(csp).toContain("connect-src 'self' ws:");
    expect(directive(csp, "script-src")).not.toContain("unsafe-inline");
    expect(directive(csp, "style-src")).toBe("style-src 'self' 'unsafe-inline'");
  });

  it("rechaza un nonce vacío o con caracteres que romperían la directiva", () => {
    expect(() => buildCsp(false, "")).toThrow(/nonce/);
    expect(() => buildCsp(false, "tiene espacio")).toThrow(/nonce/);
    expect(() => buildCsp(false, "comilla'mal")).toThrow(/nonce/);
  });

  it("el nonce generado entra en la CSP y no se repite en dos llamadas", () => {
    const a = generateNonce();
    const b = generateNonce();
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a).not.toBe(b);
    expect(buildCsp(false, a)).toContain(`'nonce-${a}'`);
  });

  it("las cabeceras estáticas no incluyen la CSP", () => {
    expect(baseSecurityHeaders().map((h) => h.key)).toEqual([
      "X-Content-Type-Options",
      "Referrer-Policy",
      "X-Frame-Options",
      "Permissions-Policy",
    ]);
  });
});
