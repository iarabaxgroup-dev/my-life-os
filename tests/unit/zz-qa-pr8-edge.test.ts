// Casos límite de QA Engineer para el PR #8 (F1-02), copiados de
// https://github.com/iarabaxgroup-dev/my-life-os/pull/8#issuecomment-6581070462
// Autoría: QA Engineer (AI Software Factory). QA-8-1..3 (MEDIA) y QA-8-4..8 (BAJA).
/* eslint-disable @typescript-eslint/no-explicit-any -- tests de QA copiados tal cual */
import { describe, it, expect } from "vitest";
import { redact, redactString, createLogger } from "../../src/core/logger";
import { ValidationError, toHttpError } from "../../src/core/errors";
const S = "SuperSecreto";
const leaks = (v: unknown) => JSON.stringify(v).includes(S);
describe("QA PR8 edge", () => {
  it("url pass con @", () => expect(redactString(`postgresql://u:p@${S}@db/x`)).not.toContain(S));
  it("url pass con @ (sin prefijo)", () =>
    expect(redactString(`postgresql://u:${S}@x@db/x`)).not.toContain(S));
  it("url sin usuario", () => expect(redactString(`postgresql://:${S}@db/x`)).not.toContain(S));
  it("url usuario con guion", () =>
    expect(redactString(`postgres://my-user:${S}@db:5432/x`)).not.toContain(S));
  it("password con comillas", () => expect(redactString(`password="${S}"`)).not.toContain(S));
  it("json password", () => expect(redactString(`{"password":"${S}"}`)).not.toContain(S));
  it("access_token=", () => expect(redactString(`access_token=${S}`)).not.toContain(S));
  it("client_secret=", () => expect(redactString(`client_secret=${S}`)).not.toContain(S));
  it("DB_PASSWORD=", () => expect(redactString(`DB_PASSWORD=${S}`)).not.toContain(S));
  it("pwd=", () => expect(redactString(`pwd=${S}`)).not.toContain(S));
  it("bearer minúsculas", () =>
    expect(redactString(`authorization: bearer ${S}`)).not.toContain(S));
  it("Basic auth", () => expect(redactString(`Authorization: Basic ${S}`)).not.toContain(S));
  it("query ?token=", () => expect(redactString(`https://x/cb?token=${S}&a=1`)).not.toContain(S));
  it("clave sensible anidada", () =>
    expect(leaks(redact({ a: { b: [{ apiKey: S }] } }))).toBe(false));
  it("cause cadena 10 niveles", () => {
    let e: unknown = new Error(`postgresql://u:${S}@db/x`);
    for (let i = 0; i < 10; i++) e = new Error("w" + i, { cause: e });
    expect(leaks(redact(e))).toBe(false);
  });
  it("ciclo en cause", () => {
    const e: any = new Error("a");
    e.cause = e;
    expect(() => JSON.stringify(redact(e))).not.toThrow();
  });
  it("AggregateError", () =>
    expect(leaks(redact(new AggregateError([new Error(`password=${S}`)], "agg")))).toBe(false));
  it("prop propia en Error", () => {
    const e: any = new Error("x");
    e.config = { headers: { Authorization: S } };
    expect(leaks(redact(e))).toBe(false);
  });
  it("referencia repetida no es Circular", () => {
    const o = { v: 1 };
    expect(JSON.stringify(redact({ a: o, b: o }))).not.toContain("Circular");
  });
  it("Date se conserva", () =>
    expect(JSON.stringify(redact({ d: new Date(0) }))).toContain("1970"));
  it("BigInt no rompe el logger", () => {
    const l = createLogger({ sink: () => {} });
    expect(() => l.info("x", { n: 1n } as any)).not.toThrow();
  });
  it("getter que lanza no rompe", () => {
    const l = createLogger({ sink: () => {} });
    const o = {
      get x() {
        throw new Error("boom");
      },
    };
    expect(() => l.info("x", { o })).not.toThrow();
  });
  it("ctx no pisa level/time/msg", () => {
    let line = "";
    const l = createLogger({ sink: (s) => (line = s) });
    l.error("real", { level: "debug", msg: "falso", time: "x" });
    const j = JSON.parse(line);
    expect([j.level, j.msg]).toEqual(["error", "real"]);
  });
  it("msg con secreto", () => {
    let line = "";
    createLogger({ sink: (s) => (line = s) }).info(`conn postgresql://u:${S}@db/x`);
    expect(line).not.toContain(S);
  });
  it("nivel filtra", () => {
    let n = 0;
    createLogger({ level: "warn", sink: () => n++ }).info("x");
    expect(n).toBe(0);
  });
  it("fromZod sin input", () => {
    const v = ValidationError.fromZod([{ path: ["p"], code: "c", message: "m", input: S } as any]);
    expect(leaks(toHttpError(v))).toBe(false);
  });
  it("error desconocido 500 genérico", () => {
    const r = toHttpError(new Error(S));
    expect(r.status).toBe(500);
    expect(leaks(r)).toBe(false);
  });
  it("throw de string/null", () => {
    expect(toHttpError("x").status).toBe(500);
    expect(toHttpError(null).status).toBe(500);
  });
});
