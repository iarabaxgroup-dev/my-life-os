import { describe, expect, it } from "vitest";
import { createLogger, MAX_STRING_LENGTH, redactString, redactUnbounded } from "@/core/logger";

// QA-8-9 (ALTO): la redacción debe ser lineal. Límite generoso para CI.
const MAX_MS = 200;

function timed<T>(fn: () => T): { ms: number; result: T } {
  const t = performance.now();
  const result = fn();
  return { ms: performance.now() - t, result };
}

const KB100 = 100_000;
const adversarial: [string, string][] = [
  ["QA: token x2000 (10 KB)", "token".repeat(2000)],
  ["QA: password= + a x200000", "password=" + "a".repeat(200_000)],
  ["token x20000 (100 KB)", "token".repeat(20_000)],
  ["password= + a x100000", "password=" + "a".repeat(KB100)],
  ["password= x5000", "password=".repeat(5000)],
  ["a_ x50000 + token=x", "a_".repeat(50_000) + "token=x"],
  ["a x100000", "a".repeat(KB100)],
  ["long Bearer", "Authorization: Bearer " + "x".repeat(KB100)],
  ["Bearer x20000", "Bearer ".repeat(20_000)],
  ["URL with many @ and :", "postgres://u:" + "p@:".repeat(33_000) + "@db/x"],
  ["many scheme://", "a://".repeat(25_000)],
  ['JSON "token": unclosed', '"token":"' + "a".repeat(KB100)],
  ["quoted escapes", "secret='" + "\\'".repeat(50_000)],
];

describe("logger: sin ReDoS (QA-8-9)", () => {
  it.each(adversarial)("redactString lineal con cap: %s", (_n, input) => {
    const { ms, result } = timed(() => redactString(input));
    expect(ms).toBeLessThan(MAX_MS);
    expect(result.length).toBeLessThanOrEqual(2 * MAX_STRING_LENGTH);
  });

  it.each(adversarial)("regex lineales SIN cap (100 KB+): %s", (_n, input) => {
    const { ms } = timed(() => redactUnbounded(input));
    expect(ms).toBeLessThan(MAX_MS);
  });

  it("también sin cap vía parámetro maxLength", () => {
    const { ms } = timed(() => redactString("token".repeat(20_000), Infinity));
    expect(ms).toBeLessThan(MAX_MS);
  });

  it("log() con entradas adversarias es rápido", () => {
    const lines: string[] = [];
    const log = createLogger({ sink: (l) => lines.push(l) });
    const { ms } = timed(() => {
      for (const [, input] of adversarial) log.info(input, { ua: input });
    });
    expect(ms).toBeLessThan(MAX_MS * 5);
    expect(lines).toHaveLength(adversarial.length);
  });

  it("sigue ocultando secretos en entradas largas", () => {
    expect(redactUnbounded("a_".repeat(50_000) + "token=s3cr3t")).not.toContain("s3cr3t");
    expect(redactUnbounded("x ".repeat(50_000) + "Bearer abc.def")).not.toContain("abc.def");
    expect(redactUnbounded("x ".repeat(50_000) + "postgres://u:p@ss@db/x")).not.toContain("p@ss");
    expect(redactString("password=" + "a".repeat(KB100))).not.toMatch(/a{10}/);
    expect(redactUnbounded('secret="' + "b".repeat(10_000) + '" next')).toBe(
      'secret="[REDACTED]" next',
    );
    expect(redactUnbounded("Bearer " + "c".repeat(KB100))).toBe("Bearer [REDACTED]");
    expect(redactString('{"api_key":"k3y"} ' + "z".repeat(KB100))).not.toContain("k3y");
  });

  it("trunca y marca las cadenas largas", () => {
    const r = redactString("z".repeat(MAX_STRING_LENGTH + 10));
    expect(r.endsWith("…[truncated]")).toBe(true);
    expect(r.length).toBe(MAX_STRING_LENGTH + "…[truncated]".length);
  });
});
