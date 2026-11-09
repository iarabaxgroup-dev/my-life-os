import { describe, expect, it } from "vitest";
import {
  BreachCheckError,
  isPasswordBreached,
  readBoundedBody,
  rangeContainsSuffix,
  sha1Hex,
} from "@/server/auth/breached-password";

const PASSWORD = "fake-unit-breached-01";
const RANGE = "https://api.pwnedpasswords.com/range";

describe("contraseñas filtradas (prefijo, sin la contraseña)", () => {
  it("solo pide los 5 primeros hex y reconoce el sufijo", async () => {
    const digest = sha1Hex(PASSWORD);
    const prefix = digest.slice(0, 5);
    const suffix = digest.slice(5);
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(`${suffix}:2\r\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:0\n`, {
        status: 200,
      });
    }) as typeof fetch;
    expect(await isPasswordBreached(PASSWORD, { fetchImpl, rangeUrl: RANGE })).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${RANGE}/${prefix}`);
    expect(calls[0]?.url).not.toContain(PASSWORD);
    expect(calls[0]?.init?.method).toBe("GET");
    expect(calls[0]?.init?.redirect).toBe("manual");
    expect(calls[0]?.init?.body ?? null).toBeNull();
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("Add-Padding")).toBe("true");
    expect(headers.get("User-Agent")).not.toContain(PASSWORD);
  });

  it("un sufijo ausente o con cuenta 0 no está filtrado", async () => {
    expect(rangeContainsSuffix("ABCDEF:0\n", "ABCDEF")).toBe(false);
    const fetchImpl = (async () =>
      new Response("0123456789ABCDEF0123456789ABCDEF012:1\n", { status: 200 })) as typeof fetch;
    expect(await isPasswordBreached(PASSWORD, { fetchImpl, rangeUrl: RANGE })).toBe(false);
  });

  it("si la red falla o redirige, no dice si estaba filtrada y no incluye la contraseña", async () => {
    const failing = (async () => {
      throw new Error(`boom ${PASSWORD}`);
    }) as typeof fetch;
    await expect(
      isPasswordBreached(PASSWORD, { fetchImpl: failing, rangeUrl: RANGE }),
    ).rejects.toBeInstanceOf(BreachCheckError);
    const redirect = (async () => new Response(null, { status: 302 })) as typeof fetch;
    const err = await isPasswordBreached(PASSWORD, { fetchImpl: redirect, rangeUrl: RANGE }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(BreachCheckError);
    expect((err as Error).message).not.toContain(PASSWORD);
  });

  it("lee el cuerpo por trozos y cancela al pasar el tope", async () => {
    const pulls = { n: 0 };
    const cancelled = { v: false };
    const parts = ["aaaa", "bbbb", "cccc", "dddd-SECRETO"];
    const response = chunked(parts, pulls, cancelled);
    await expect(readBoundedBody(response, 8)).rejects.toBeInstanceOf(BreachCheckError);
    expect(cancelled.v).toBe(true);
    expect(pulls.n).toBe(3);
    expect(parts[3]).toContain("SECRETO");

    const okPulls = { n: 0 };
    const okCancel = { v: false };
    const exact = await readBoundedBody(chunked(["aaaa", "bbbb"], okPulls, okCancel), 8);
    expect(exact).toBe("aaaabbbb");
    expect(okCancel.v).toBe(false);

    const underPulls = { n: 0 };
    const underCancel = { v: false };
    const under = await readBoundedBody(chunked(["aa", "bb"], underPulls, underCancel), 8);
    expect(under).toBe("aabb");
    expect(underCancel.v).toBe(false);
    expect(underPulls.n).toBeGreaterThan(1);
  });
});

function chunked(parts: string[], pulls: { n: number }, cancelled: { v: boolean }): Response {
  const remaining = [...parts];
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls.n += 1;
      const next = remaining.shift();
      if (next === undefined) {
        controller.close();
        return;
      }
      controller.enqueue(new TextEncoder().encode(next));
    },
    cancel() {
      cancelled.v = true;
    },
  });
  return new Response(stream, { status: 200 });
}
