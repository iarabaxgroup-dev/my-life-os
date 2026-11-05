import { describe, expect, it } from "vitest";
import { normalizeIp, resolveClientIp } from "@/server/auth/client-ip";
import { sessionCookieOptions, hashSessionToken } from "@/server/auth/session";

describe("resolveClientIp (D-023)", () => {
  it("sin proxy de confianza ignora X-Forwarded-For", () => {
    expect(
      resolveClientIp({
        forwardedFor: "198.51.100.9",
        socketIp: "203.0.113.4",
        trustedProxy: undefined,
      }),
    ).toBe("203.0.113.4");
  });

  it("si el peer no es el proxy, no acepta la cabecera aunque TRUSTED_PROXY esté definido", () => {
    expect(
      resolveClientIp({
        forwardedFor: "198.51.100.9",
        socketIp: "203.0.113.4",
        trustedProxy: "10.0.0.2",
      }),
    ).toBe("203.0.113.4");
  });

  it("con el proxy de confianza usa la IP de la derecha que no sea el propio proxy", () => {
    expect(
      resolveClientIp({
        forwardedFor: "198.51.100.9, 203.0.113.8, 10.0.0.2",
        socketIp: "10.0.0.2",
        trustedProxy: "10.0.0.2",
      }),
    ).toBe("203.0.113.8");
  });

  it("sin IP de socket no fía de la cabecera", () => {
    expect(
      resolveClientIp({
        forwardedFor: "198.51.100.9",
        socketIp: null,
        trustedProxy: "10.0.0.2",
      }),
    ).toBeNull();
  });

  it("normaliza IPv4 mapeada en IPv6", () => {
    expect(normalizeIp("::ffff:127.0.0.1")).toBe("127.0.0.1");
  });
});

describe("cookie de sesión", () => {
  it("es HttpOnly y SameSite=Lax; Secure solo con https", () => {
    const http = sessionCookieOptions("http://127.0.0.1:3000");
    expect(http).toMatchObject({ httpOnly: true, sameSite: "lax", secure: false, path: "/" });
    expect(sessionCookieOptions("https://life.local").secure).toBe(true);
  });

  it("el hash no es el token", () => {
    const token = "a".repeat(43);
    expect(hashSessionToken(token)).not.toBe(token);
    expect(hashSessionToken(token)).toHaveLength(64);
  });
});
