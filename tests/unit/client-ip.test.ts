import { createServer } from "node:http";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import { normalizeIp, resolveClientIp, rightmostForwardedIp } from "@/server/http/client-ip";
import { clientIpFrom } from "@/server/http/request-ip";
import {
  installSocketStamp,
  stampSocketHeaders,
  verifiedSocketIp,
} from "@/server/http/socket-stamp";

describe("IP del cliente (D-023)", () => {
  it("normaliza IPv4-mapeada y rechaza texto", () => {
    expect(normalizeIp(" ::ffff:127.0.0.1 ")).toBe("127.0.0.1");
    expect(normalizeIp("::1")).toBe("::1");
    expect(normalizeIp("no-es-ip")).toBeNull();
    expect(normalizeIp("127.0.0.1%eth0")).toBe("127.0.0.1");
    expect(normalizeIp("no%eth0")).toBeNull();
  });

  it("se queda con la IP de la derecha", () => {
    expect(rightmostForwardedIp(" 8.8.8.8, no, 198.51.100.23 ")).toBe("198.51.100.23");
    expect(rightmostForwardedIp("no-vale")).toBeNull();
  });

  it("ignora X-Forwarded-For si el socket no es el proxy de confianza", () => {
    expect(
      resolveClientIp({
        socketIp: "127.0.0.1",
        forwardedFor: "198.51.100.8",
        trustedProxy: "192.0.2.10",
      }),
    ).toBe("127.0.0.1");
    expect(
      resolveClientIp({ socketIp: null, forwardedFor: "198.51.100.8", trustedProxy: "192.0.2.10" }),
    ).toBe("unverified");
  });

  it("con el proxy de confianza usa la IP de la derecha, también si el socket viene mapeado", () => {
    expect(
      resolveClientIp({
        socketIp: "::ffff:192.0.2.10",
        forwardedFor: "8.8.8.8, 198.51.100.23",
        trustedProxy: "192.0.2.10",
      }),
    ).toBe("198.51.100.23");
    expect(
      resolveClientIp({
        socketIp: "192.0.2.10",
        forwardedFor: null,
        trustedProxy: "192.0.2.10",
      }),
    ).toBe("192.0.2.10");
  });

  it("un sello falso no cuenta y uno bueno sí", () => {
    const headers = new Headers({ "x-forwarded-for": "8.8.8.8, 198.51.100.23" });
    stampSocketHeaders(headers, "192.0.2.10");
    expect(clientIpFrom(headers, "192.0.2.10")).toBe("198.51.100.23");
    expect(clientIpFrom(headers, undefined)).toBe("192.0.2.10");
    headers.set("x-myos-socket-mac", "forged");
    expect(verifiedSocketIp(headers)).toBeNull();
    expect(clientIpFrom(headers, "192.0.2.10")).toBe("unverified");
  });

  it("el servidor HTTP sustituye el sello que manda el cliente por la IP del socket", async () => {
    installSocketStamp();
    const seen: string[] = [];
    const server = createServer((req, res) => {
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (typeof value === "string") headers.set(key, value);
      }
      seen.push(
        resolveClientIp({
          socketIp: verifiedSocketIp(headers),
          forwardedFor: headers.get("x-forwarded-for"),
          trustedProxy: "192.0.2.10",
        }),
      );
      res.end("ok");
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    await fetch(`http://127.0.0.1:${port}/`, {
      headers: {
        "x-myos-socket-ip": "198.51.100.7",
        "x-myos-socket-mac": "forged",
        "x-forwarded-for": "198.51.100.8",
      },
    });
    server.close();
    expect(seen).toEqual(["127.0.0.1"]);
  });
});
