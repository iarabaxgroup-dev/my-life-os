// CR63-3: ejercita `installBodyDeadline()` (el parche real de `http.Server`) y no una réplica.
// Los plazos son cortos y se inyectan en la primera instalación; las cotas de tiempo solo miran
// por debajo (no hay «< N ms») para no depender de la carga del runner.
import { createServer, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { installBodyDeadline } from "@/server/http/body-deadline";
import { DEFAULT_BODY_LIMIT, DEFAULT_JSON_LIMIT } from "@/server/http/body-limits";
import { installSocketStamp } from "@/server/http/socket-stamp";
import { jsonBody, rawRequest } from "../helpers/raw-http";

const TIMEOUT = 250;
const seen: { url: string; stamped: boolean; bytes: number }[] = [];
let server: Server;
let port: number;
let app: string;

beforeAll(async () => {
  const before = Server.prototype.emit;
  installSocketStamp();
  installBodyDeadline({ timeoutMs: TIMEOUT });
  expect(Server.prototype.emit).not.toBe(before); // el parche se aplicó de verdad
  // Hace de Next: no responde hasta que llega el cuerpo entero.
  server = createServer((req, res) => {
    const reply = (bytes: number) => {
      seen.push({ url: req.url ?? "", stamped: "x-myos-socket-mac" in req.headers, bytes });
      res.setHeader("Content-Type", "application/json");
      res.end('{"ok":true}');
    };
    if (req.url?.startsWith("/slow")) {
      // Handler lento que ni lee el cuerpo: el plazo no puede cortar una petición ya completa.
      setTimeout(() => reply(0), TIMEOUT * 2);
      return;
    }
    const read = () => {
      let bytes = 0;
      req.on("data", (c: Buffer) => (bytes += c.length));
      req.on("end", () => reply(bytes));
    };
    // Next empieza a leer el cuerpo más tarde (tras el middleware): no se puede haber perdido nada.
    if (req.url?.startsWith("/late")) setTimeout(read, 50);
    else read();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
  app = `http://127.0.0.1:${port}`;
  vi.stubEnv("APP_URL", app);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const jsonHeaders = () => ({
  Origin: app,
  "X-Requested-With": "myos",
  "Content-Type": "application/json",
});

describe("installBodyDeadline() sobre un http.Server real", () => {
  it("Content-Length mayor que el cuerpo → 408 tras el plazo, JSON limpio y socket cerrado", async () => {
    const r = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...jsonHeaders(), "Content-Length": "100" },
      body: '{"a":"b"}',
    });
    expect(r.status).toBe("HTTP/1.1 408 Request Timeout");
    expect(r.firstByteMs).toBeGreaterThanOrEqual(TIMEOUT - 50);
    expect(jsonBody(r).error.code).toBe("REQUEST_TIMEOUT");
    expect(r.headers).toContain("connection: close");
    expect(r.closed).toBe(true); // el servidor cerró el socket (no lo hizo el cliente)
    expect(seen).toHaveLength(0); // Next nunca llegó a ver un cuerpo completo
  });

  it("Content-Length por encima del tope JSON → 413 sin esperar y socket cerrado", async () => {
    const r = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...jsonHeaders(), "Content-Length": String(DEFAULT_JSON_LIMIT + 1) },
      waitMs: 5000,
    });
    expect(r.status).toBe("HTTP/1.1 413 Payload Too Large");
    expect(r.firstByteMs).toBeLessThan(TIMEOUT); // antes de que venza el plazo
    expect(jsonBody(r).error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(r.closed).toBe(true);
  });

  it("CR63-1: chunked que supera el tope JSON → 413, conexión cerrada y sin seguir recibiendo", async () => {
    // 1 KB cada 5 ms, hasta 4 MB si nadie lo corta: el tope es 16 KB (+ margen de encuadre).
    const r = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: jsonHeaders(),
      chunked: { chunks: 4096, chunkSize: 1024 },
      waitMs: 5000,
    });
    expect(r.status).toBe("HTTP/1.1 413 Payload Too Large");
    expect(r.closed).toBe(true);
    expect(r.sentBytes).toBeLessThan(DEFAULT_JSON_LIMIT * 4);
    expect(seen).toHaveLength(0);
  });

  it("CR63-1: tope global de 1 MB en una ruta que no es mutación JSON", async () => {
    const r = await rawRequest({
      port,
      path: "/login",
      headers: { "Content-Type": "text/plain", "Next-Action": "abc" },
      chunked: { chunks: 40, chunkSize: 65536, intervalMs: 1 }, // ~2,6 MB si nadie lo corta
      waitMs: 8000,
    });
    expect(r.status).toBe("HTTP/1.1 413 Payload Too Large");
    expect(r.closed).toBe(true);
    expect(r.sentBytes).toBeLessThan(DEFAULT_BODY_LIMIT * 2);
  });

  it("D-036 primero: el exceso de bytes con Origin ajeno da 403 y con text/plain, 415", async () => {
    const foreign = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...jsonHeaders(), Origin: "http://evil.test" },
      chunked: { chunks: 4096, chunkSize: 1024 },
      waitMs: 5000,
    });
    expect(foreign.status).toBe("HTTP/1.1 403 Forbidden");
    expect(foreign.closed).toBe(true);
    const text = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...jsonHeaders(), "Content-Type": "text/plain" },
      chunked: { chunks: 4096, chunkSize: 1024 },
      waitMs: 5000,
    });
    expect(text.status).toBe("HTTP/1.1 415 Unsupported Media Type");
  });

  it("un cuerpo legítimo (chunked y con Content-Length) llega entero a Next: el contador no consume el stream", async () => {
    seen.length = 0;
    const chunked = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: jsonHeaders(),
      chunked: { chunks: 8, chunkSize: 1024, terminate: true },
    });
    expect(chunked.status).toBe("HTTP/1.1 200 OK");
    expect(seen.at(-1)).toMatchObject({ bytes: 8 * 1024, stamped: true });
    const body = JSON.stringify({ pad: "y".repeat(5000) });
    const sized = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...jsonHeaders(), "Content-Length": String(Buffer.byteLength(body)) },
      body,
    });
    expect(sized.status).toBe("HTTP/1.1 200 OK");
    expect(seen.at(-1)).toMatchObject({ bytes: Buffer.byteLength(body), stamped: true });
  });

  it("el lector de Next puede llegar tarde y recibe el cuerpo completo", async () => {
    seen.length = 0;
    const body = JSON.stringify({ pad: "z".repeat(5000) });
    const r = await rawRequest({
      port,
      path: "/late",
      headers: { ...jsonHeaders(), "Content-Length": String(Buffer.byteLength(body)) },
      body,
    });
    expect(r.status).toBe("HTTP/1.1 200 OK");
    expect(seen.at(-1)?.bytes).toBe(Buffer.byteLength(body));
  });

  it("una petición completa con handler lento (más que el plazo) no recibe 408", async () => {
    const body = '{"a":1}';
    const r = await rawRequest({
      port,
      path: "/slow",
      headers: { ...jsonHeaders(), "Content-Length": String(body.length) },
      body,
    });
    expect(r.status).toBe("HTTP/1.1 200 OK");
  });

  it("instalación idempotente: otra llamada no envuelve `emit` otra vez", async () => {
    const installed = Server.prototype.emit;
    installBodyDeadline({ timeoutMs: 1 }); // opciones distintas: se ignoran
    installSocketStamp();
    expect(Server.prototype.emit).toBe(installed);
    const r = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...jsonHeaders(), "Content-Length": "100" },
      body: "{}",
    });
    expect(r.status).toBe("HTTP/1.1 408 Request Timeout");
    expect(r.firstByteMs).toBeGreaterThanOrEqual(TIMEOUT - 50); // plazo de la 1.ª instalación
  });

  it("keep-alive: dos peticiones completas en el mismo socket y el plazo no cierra el socket", async () => {
    const net = await import("node:net");
    const body = '{"a":1}';
    const request = (id: number) =>
      [
        `POST /api/v1/auth/login?n=${id} HTTP/1.1`,
        `Host: 127.0.0.1:${port}`,
        `Origin: ${app}`,
        "X-Requested-With: myos",
        "Content-Type: application/json",
        `Content-Length: ${body.length}`,
        "",
        body,
      ].join("\r\n");
    const result = await new Promise<{ responses: number; closed: boolean }>((resolve) => {
      const socket = net.connect(port, "127.0.0.1", () => {
        socket.write(request(1));
        setTimeout(() => socket.write(request(2)), TIMEOUT + 100); // más tarde que el plazo
      });
      let buf = "";
      let closed = false;
      socket.on("data", (d) => (buf += d.toString()));
      socket.on("close", () => (closed = true));
      setTimeout(
        () => {
          socket.destroy();
          resolve({ responses: (buf.match(/HTTP\/1\.1 200 OK/g) ?? []).length, closed });
        },
        TIMEOUT * 3 + 200,
      );
    });
    expect(result).toEqual({ responses: 2, closed: false });
  });
});
