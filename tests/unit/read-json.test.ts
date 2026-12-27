import { afterEach, describe, expect, it, vi } from "vitest";
import { PayloadTooLargeError, RequestTimeoutError, ValidationError } from "@/core/errors";
import { BODY_READ_TIMEOUT_MS, DEFAULT_JSON_LIMIT, readJsonBody } from "@/server/http/read-json";

const URL_ = "http://127.0.0.1:3999/api/v1/auth/login";

/** Stream que entrega `chunks` y luego no termina nunca (cliente que no cierra el cuerpo). */
function stallingStream(chunks: Uint8Array[] = []) {
  const state = { pulls: 0, cancelled: false };
  const queue = [...chunks];
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        state.pulls += 1;
        const next = queue.shift();
        if (next) controller.enqueue(next);
        else return new Promise<void>(() => {}); // nunca resuelve
      },
      cancel() {
        state.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, state };
}

function post(body: ReadableStream<Uint8Array> | string, headers: Record<string, string> = {}) {
  return new Request(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
    // @ts-expect-error Node exige duplex con un stream como cuerpo
    duplex: "half",
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("readJsonBody: plazo (OBS-1)", () => {
  it("el plazo por defecto es de 10 s", () => {
    expect(BODY_READ_TIMEOUT_MS).toBe(10_000);
  });

  it("un stream que nunca termina → RequestTimeoutError (408) y cancela el lector", async () => {
    vi.useFakeTimers();
    const { stream, state } = stallingStream();
    const result = readJsonBody(post(stream)).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(BODY_READ_TIMEOUT_MS - 1);
    expect(state.cancelled).toBe(false); // todavía no ha vencido
    await vi.advanceTimersByTimeAsync(1);
    const err = await result;
    expect(err).toBeInstanceOf(RequestTimeoutError);
    expect((err as RequestTimeoutError).status).toBe(408);
    expect((err as RequestTimeoutError).code).toBe("REQUEST_TIMEOUT");
    await vi.advanceTimersByTimeAsync(0);
    expect(state.cancelled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("el plazo es total: unos bytes y luego silencio también vence", async () => {
    vi.useFakeTimers();
    const { stream } = stallingStream([new TextEncoder().encode('{"email":')]);
    const result = readJsonBody(post(stream, { "content-length": "100" })).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(BODY_READ_TIMEOUT_MS);
    expect(await result).toBeInstanceOf(RequestTimeoutError);
  });

  it("el plazo se puede inyectar", async () => {
    vi.useFakeTimers();
    const { stream } = stallingStream();
    const result = readJsonBody(post(stream), DEFAULT_JSON_LIMIT, { timeoutMs: 50 }).catch(
      (e: unknown) => e,
    );
    await vi.advanceTimersByTimeAsync(50);
    expect(await result).toBeInstanceOf(RequestTimeoutError);
  });

  it("el error no revela tiempos ni detalles internos", () => {
    const err = new RequestTimeoutError();
    expect(err.message).not.toMatch(/\d/);
    expect(err.details).toBeUndefined();
  });

  it("un cuerpo que llega a tiempo se lee y no deja temporizadores", async () => {
    vi.useFakeTimers();
    const body = await readJsonBody(post('{"ok":true}'));
    expect(body).toEqual({ ok: true });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("readJsonBody: tope y formato (sin cambios)", () => {
  it("Content-Length mayor que el tope → 413 sin leer el cuerpo", async () => {
    const { stream, state } = stallingStream();
    const err = await readJsonBody(
      post(stream, { "content-length": String(DEFAULT_JSON_LIMIT + 1) }),
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PayloadTooLargeError);
    expect(state.pulls).toBe(0);
  });

  it.each(["abc", "-1", "1.5", "0x10", " "])("Content-Length no numérico %j → 413", async (v) => {
    // `Headers` no admite fijar valores raros, así que se simula la petición.
    const fake = {
      headers: { get: (n: string) => (n === "content-length" ? v : null) },
      body: null,
    };
    await expect(readJsonBody(fake as unknown as Request)).rejects.toBeInstanceOf(
      PayloadTooLargeError,
    );
  });

  it("sin cabecera, un stream que supera el tope → 413 y cancela", async () => {
    const big = new Uint8Array(DEFAULT_JSON_LIMIT + 1).fill(0x20);
    const { stream, state } = stallingStream([big]);
    await expect(readJsonBody(post(stream))).rejects.toBeInstanceOf(PayloadTooLargeError);
    expect(state.cancelled).toBe(true);
  });

  it("JSON roto o UTF-8 inválido → 400", async () => {
    await expect(readJsonBody(post("{no"))).rejects.toBeInstanceOf(ValidationError);
    const bad = new Request(URL_, { method: "POST", body: new Uint8Array([0xff, 0xfe]) });
    await expect(readJsonBody(bad)).rejects.toBeInstanceOf(ValidationError);
  });
});
