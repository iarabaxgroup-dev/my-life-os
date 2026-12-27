// OBS-1 / CR63-1 / CR63-3: prueba con socket crudo, sobre el servidor real de Next, que el parche
// de la capa HTTP (`installBodyDeadline`, instalado desde `instrumentation-node.ts`) está activo:
// el 413 por tamaño y el 408 por plazo. Si una versión de Next dejara de ejecutar `register()` o
// de pasar por `Server.prototype.emit`, esta prueba falla (a diferencia de los tests unitarios).
import { expect, test } from "@playwright/test";
import { jsonBody, rawRequest } from "../helpers/raw-http";

test.describe("cuerpos de petición en el servidor real", () => {
  let port: number;
  let origin: string;
  let headers: Record<string, string>;

  test.beforeEach(({ baseURL }) => {
    const url = new URL(baseURL ?? "http://127.0.0.1:3100");
    port = Number(url.port);
    origin = url.origin;
    headers = {
      Origin: origin,
      "X-Requested-With": "myos",
      "Content-Type": "application/json",
    };
  });

  test("Content-Length por encima de 16 KB → 413 inmediato y conexión cerrada", async () => {
    const r = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...headers, "Content-Length": "999999" },
      waitMs: 5000,
    });
    expect(r.status).toBe("HTTP/1.1 413 Payload Too Large");
    expect(jsonBody(r).error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(r.firstByteMs).toBeLessThan(3000);
    expect(r.closed).toBe(true);
  });

  test("chunked sin fin en login → 413 al pasar el tope, sin seguir recibiendo", async () => {
    const r = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers,
      chunked: { chunks: 4096, chunkSize: 1024 },
      waitMs: 8000,
    });
    expect(r.status).toBe("HTTP/1.1 413 Payload Too Large");
    expect(r.closed).toBe(true);
    expect(r.sentBytes).toBeLessThan(1024 * 1024);
  });

  test("Origin ajeno: el exceso de bytes da 403 (D-036 primero)", async () => {
    const r = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...headers, Origin: "http://evil.test" },
      chunked: { chunks: 4096, chunkSize: 1024 },
      waitMs: 8000,
    });
    expect(r.status).toBe("HTTP/1.1 403 Forbidden");
  });

  test("Content-Length mayor que el cuerpo real y socket abierto → 408 a ~10 s y socket cerrado", async () => {
    test.setTimeout(40_000);
    const r = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...headers, "Content-Length": "100" },
      body: '{"a":"b"}',
      waitMs: 25_000,
    });
    expect(r.status).toBe("HTTP/1.1 408 Request Timeout");
    expect(jsonBody(r).error.code).toBe("REQUEST_TIMEOUT");
    expect(r.firstByteMs).toBeGreaterThanOrEqual(9000);
    expect(r.firstByteMs).toBeLessThan(20_000);
    expect(r.closed).toBe(true);
  });

  test("una petición normal sigue funcionando (400 de validación, no 408/413)", async () => {
    const body = "{}";
    const r = await rawRequest({
      port,
      path: "/api/v1/auth/login",
      headers: { ...headers, "Content-Length": String(body.length) },
      body,
    });
    expect(r.status).toBe("HTTP/1.1 400 Bad Request");
  });
});
