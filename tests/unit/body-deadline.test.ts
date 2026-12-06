import { createServer, type Server } from "node:http";
import net, { type AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  declaredLengthRejected,
  enforceBodyDeadline,
  requestHasBody,
} from "@/server/http/body-deadline";
import { DEFAULT_JSON_LIMIT } from "@/server/http/read-json";

// Servidor real con la misma política que `installBodyDeadline`, en un puerto efímero.
// "Next" aquí es un handler que espera el cuerpo entero y responde 200 (como el router de Next).
let server: Server;
let port: number;
let appUrl: string;
const reached: string[] = [];
const TIMEOUT = 300;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (enforceBodyDeadline(req, res, { timeoutMs: TIMEOUT, appUrl })) return;
    reached.push(req.url ?? "");
    req.resume();
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
  appUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

interface Raw {
  status: string;
  headers: string;
  body: string;
  ms: number;
  closed: boolean;
}

/** Socket crudo: manda la cabecera + `sent` bytes y deja el socket abierto. */
function raw(opts: {
  path?: string;
  declared?: number | string;
  sent?: string;
  /** Sustituyen a la cabecera de ese nombre (sin duplicarla). */
  override?: Record<string, string>;
  headers?: string[];
  waitMs?: number;
}): Promise<Raw> {
  const { path = "/api/v1/auth/login", declared = 100, sent = '{"a":"b"}', waitMs = 2000 } = opts;
  const base: Record<string, string> = {
    Host: `127.0.0.1:${port}`,
    Origin: appUrl,
    "X-Requested-With": "myos",
    "Content-Type": "application/json",
    "Content-Length": String(declared),
    ...opts.override,
  };
  const lines = [
    `POST ${path} HTTP/1.1`,
    ...Object.entries(base).map(([k, v]) => `${k}: ${v}`),
    ...(opts.headers ?? []),
    "",
    sent,
  ];
  return new Promise((resolve) => {
    const t0 = Date.now();
    const socket = net.connect(port, "127.0.0.1", () => socket.write(lines.join("\r\n")));
    let buf = "";
    let closed = false;
    const done = () => {
      const [head = "", ...rest] = buf.split("\r\n\r\n");
      const [status = "", ...headerLines] = head.split("\r\n");
      socket.destroy();
      resolve({
        status,
        headers: headerLines.join("\n").toLowerCase(),
        body: rest.join("\r\n\r\n"),
        ms: Date.now() - t0,
        closed,
      });
    };
    socket.on("data", (d) => {
      buf += d.toString();
      if (/\r\n\r\n[\s\S]*\}/.test(buf) || /\r\n0\r\n\r\n/.test(buf)) setTimeout(done, 50);
    });
    socket.on("close", () => {
      closed = true;
      done();
    });
    setTimeout(done, waitMs);
  });
}

describe("política de cuerpo en la capa HTTP (OBS-1)", () => {
  beforeEach(() => {
    reached.length = 0;
  });

  it("Content-Length 100 con 9 bytes y el socket abierto → 408 rápido, JSON limpio, conexión cerrada", async () => {
    const r = await raw({});
    expect(r.status).toBe("HTTP/1.1 408 Request Timeout");
    expect(r.ms).toBeGreaterThanOrEqual(TIMEOUT - 50);
    expect(r.ms).toBeLessThan(1500);
    expect(JSON.parse(r.body)).toEqual({
      error: { code: "REQUEST_TIMEOUT", message: "El cuerpo de la petición no llegó a tiempo" },
    });
    expect(r.headers).toContain("connection: close");
    expect(r.headers).toContain("cache-control: no-store");
    expect(r.headers).toContain("x-content-type-options: nosniff");
    expect(r.body).not.toMatch(/stack|node_modules|\bat \w+/);
    expect(reached).toHaveLength(1); // llegó a Next (que sigue esperando el cuerpo); lo corta el plazo
  });

  it("mismo plazo en cualquier ruta que lleve cuerpo (p. ej. acción de servidor)", async () => {
    const r = await raw({ path: "/login", headers: ["Next-Action: abc"] });
    expect(r.status).toBe("HTTP/1.1 408 Request Timeout");
    expect(reached).toHaveLength(1); // llegó a Next, que no responde: lo corta el plazo
  });

  it("Content-Length > tope en una mutación JSON válida → 413 inmediato, sin esperar al plazo", async () => {
    const r = await raw({ declared: DEFAULT_JSON_LIMIT + 1, waitMs: 2000 });
    expect(r.status).toBe("HTTP/1.1 413 Payload Too Large");
    expect(r.ms).toBeLessThan(TIMEOUT);
    expect(JSON.parse(r.body).error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(reached).toHaveLength(0);
  });

  it("D-036 primero: con Origin ajeno el tamaño no decide; se aplica el plazo (408), no el 413", async () => {
    const r = await raw({
      declared: 999_999,
      override: { Origin: "http://evil.test" },
    });
    expect(r.status).toBe("HTTP/1.1 408 Request Timeout");
  });

  it("sin Content-Type JSON tampoco se decide por tamaño aquí (manda el 415 del middleware)", async () => {
    const r = await raw({ declared: 999_999, override: { "Content-Type": "text/plain" } });
    expect(r.status).toBe("HTTP/1.1 408 Request Timeout");
  });

  it("un cuerpo completo y a tiempo llega a Next y no se corta", async () => {
    const body = '{"a":"b"}';
    const r = await raw({ declared: Buffer.byteLength(body), sent: body });
    expect(r.status).toBe("HTTP/1.1 200 OK");
    expect(reached).toContain("/api/v1/auth/login");
    // Pasado el plazo no queda ningún temporizador que corte la conexión.
    await new Promise((resolve) => setTimeout(resolve, TIMEOUT + 100));
  });

  it("una petición sin cuerpo (GET) no arma plazo", async () => {
    const res = await new Promise<string>((resolve) => {
      const s = net.connect(port, "127.0.0.1", () =>
        s.write(`GET /x HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`),
      );
      let out = "";
      s.on("data", (d) => (out += d.toString()));
      s.on("close", () => resolve(out));
    });
    expect(res.startsWith("HTTP/1.1 200")).toBe(true);
  });
});

describe("helpers puros", () => {
  it("requestHasBody", () => {
    expect(requestHasBody({})).toBe(false);
    expect(requestHasBody({ "content-length": "0" })).toBe(false);
    expect(requestHasBody({ "content-length": "00" })).toBe(false);
    expect(requestHasBody({ "content-length": "5" })).toBe(true);
    expect(requestHasBody({ "transfer-encoding": "chunked" })).toBe(true);
  });

  it("declaredLengthRejected", () => {
    expect(declaredLengthRejected({}, 10)).toBe(false);
    expect(declaredLengthRejected({ "content-length": "10" }, 10)).toBe(false);
    expect(declaredLengthRejected({ "content-length": "11" }, 10)).toBe(true);
    expect(declaredLengthRejected({ "content-length": "abc" }, 10)).toBe(true);
  });

  it("sin APP_URL (no hay criterio D-036 que aplicar) el tamaño decide: 413 por adelantado", () => {
    const sent: { status?: number; body?: string } = {};
    const res = {
      headersSent: false,
      writableEnded: false,
      statusCode: 0,
      setHeader: () => {},
      end: (body: string) => {
        sent.status = res.statusCode;
        sent.body = body;
      },
    };
    const req = {
      headers: { "content-length": "99999" },
      url: "/api/v1/auth/login",
      method: "POST",
      complete: true,
    } as never;
    expect(enforceBodyDeadline(req, res as never, { appUrl: "" })).toBe(true);
    expect(sent.status).toBe(413);
  });

  it("política por ruta: una ruta de subida puede fijar su propio tope", () => {
    const policies = [
      { match: (p: string) => p === "/api/v1/files", policy: { maxBytes: 5 * 1024 * 1024 } },
    ];
    const res = { headersSent: false, writableEnded: false } as never;
    const upload = {
      headers: { "content-length": String(2 * 1024 * 1024) },
      url: "/api/v1/files",
      method: "POST",
      complete: true,
    } as never;
    expect(enforceBodyDeadline(upload, res, { routePolicies: policies })).toBe(false);
  });
});
