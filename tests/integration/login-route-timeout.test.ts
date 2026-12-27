import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// OBS-1: el handler de login no puede quedarse esperando un cuerpo que no llega.
// No toca la base de datos: el guardia D-036 y la lectura del cuerpo van antes de cualquier consulta.
const APP = "http://127.0.0.1:3999";
let POST: (req: Request) => Promise<Response>;

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://fake:fake@127.0.0.1:1/fake"); // no se conecta
  vi.stubEnv("APP_URL", APP);
  vi.stubEnv("NODE_ENV", "test");
  ({ POST } = await import("@/app/api/v1/auth/login/route"));
});

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

function neverEndingRequest(declared: string, extra: Record<string, string> = {}): Request {
  const stream = new ReadableStream<Uint8Array>(
    { pull: () => new Promise<void>(() => {}) },
    { highWaterMark: 0 },
  );
  return new Request(`${APP}/api/v1/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: APP,
      host: new URL(APP).host,
      "x-requested-with": "myos",
      "content-length": declared,
      ...extra,
    },
    body: stream,
    // @ts-expect-error Node exige duplex con un stream como cuerpo
    duplex: "half",
  });
}

describe("POST /api/v1/auth/login con cuerpo que no llega (OBS-1)", () => {
  it("Content-Length mayor que el cuerpo real → 408 JSON limpio al vencer el plazo, sin colgarse", async () => {
    vi.useFakeTimers();
    const pending = POST(neverEndingRequest("100"));
    await vi.advanceTimersByTimeAsync(10_000);
    const res = await pending;
    expect(res.status).toBe(408);
    expect(await res.json()).toEqual({
      error: { code: "REQUEST_TIMEOUT", message: "El cuerpo de la petición no llegó a tiempo" },
    });
    expect(res.headers.get("set-cookie")).toBeNull();
    vi.useRealTimers();
  });

  it("Content-Length por encima del tope → 413 inmediato", async () => {
    const res = await POST(neverEndingRequest("999999"));
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("D-036 sigue primero: Origin ajeno → 403 sin esperar el cuerpo; no-JSON → 415", async () => {
    expect((await POST(neverEndingRequest("100", { origin: "http://evil.test" }))).status).toBe(
      403,
    );
    expect((await POST(neverEndingRequest("100", { "content-type": "text/plain" }))).status).toBe(
      415,
    );
  });
});
