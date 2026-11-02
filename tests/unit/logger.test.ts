import { describe, expect, it } from "vitest";
import { createLogger, redact, redactString } from "@/core/logger";

function capture(level: "debug" | "info" = "info") {
  const lines: Record<string, unknown>[] = [];
  const log = createLogger({ level, sink: (l) => lines.push(JSON.parse(l)) });
  return { log, lines };
}

describe("logger", () => {
  it("emite JSON estructurado con nivel, mensaje y contexto", () => {
    const { log, lines } = capture();
    log.info("hola", { requestId: "r1" });
    expect(lines[0]).toMatchObject({ level: "info", msg: "hola", requestId: "r1" });
    expect(typeof lines[0]?.time).toBe("string");
  });

  it("respeta el nivel mínimo", () => {
    const { log, lines } = capture("info");
    log.debug("oculto");
    expect(lines).toHaveLength(0);
  });

  it("redacta claves sensibles, también anidadas y en child()", () => {
    const { log, lines } = capture();
    log.child({ sessionToken: "abc" }).info("login", {
      user: { email: "a@b.c", password: "hunter2" },
      headers: { authorization: "Bearer xyz", cookie: "sid=1" },
      DATABASE_URL: "postgresql://u:p@h/db",
      recoveryCode: "1234-5678",
    });
    const out = JSON.stringify(lines[0]);
    for (const s of ["abc", "hunter2", "Bearer xyz", "sid=1", "1234-5678", "u:p@"])
      expect(out).not.toContain(s);
    expect(out).toContain("a@b.c");
  });

  it("redacta credenciales dentro de URLs en strings y errores", () => {
    expect(redact("fallo en postgresql://admin:s3cr3t@db:5432/x")).toBe(
      "fallo en postgresql://admin:[REDACTED]@db:5432/x",
    );
    const e = redact(new Error("conn postgres://a:zz@h")) as { message: string };
    expect(e.message).not.toContain("zz");
  });
});

describe("logger: secretos en errores (hallazgo ALTO PR #8)", () => {
  const SECRET = "SuperSecreto";
  const msg = `connect failed postgresql://u:${SECRET}@db/x`;

  it("redact() oculta la contraseña en message y stack", () => {
    const out = redact(new Error(msg)) as Record<string, string>;
    expect(JSON.stringify(out)).not.toContain(SECRET);
    expect(out.stack).toContain("[REDACTED]");
    expect(out.message).toContain("postgresql://u:[REDACTED]@db/x");
  });

  it("oculta secretos en cause anidadas y en el contexto del log", () => {
    const inner = new Error(msg);
    const mid = new Error("prisma init", { cause: inner });
    const outer = new Error("arranque", { cause: mid });
    const { log, lines } = capture();
    log.error(msg, { err: outer, nested: { deep: [{ e: inner }] } });
    const raw = JSON.stringify(lines);
    expect(raw).not.toContain(SECRET);
    const err = lines[0]?.err as { cause: { cause: { stack: string } } };
    expect(err.cause.cause.stack).toContain("[REDACTED]");
  });

  it("soporta ciclos en cause sin colgarse", () => {
    const a = new Error(msg) as Error & { cause?: unknown };
    a.cause = a;
    const raw = JSON.stringify(redact(a));
    expect(raw).toContain("[Circular]");
    expect(raw).not.toContain(SECRET);
  });

  it("limita la profundidad", () => {
    let e: Error = new Error(msg);
    for (let i = 0; i < 20; i++) e = new Error(`n${i}`, { cause: e });
    const raw = JSON.stringify(redact(e));
    expect(raw).toContain("[MaxDepth]");
    expect(raw).not.toContain(SECRET);
  });
});

describe("logger: tokens Bearer (hallazgo BAJO PR #8)", () => {
  it("oculta Bearer en cadenas", () => {
    expect(redact("Authorization: Bearer abc.def")).toBe("Authorization: Bearer [REDACTED]");
    const { log, lines } = capture();
    log.info("llamada con Bearer eyJhbGci.x.y", { header: "bearer tok123" });
    const raw = JSON.stringify(lines);
    expect(raw).not.toContain("eyJhbGci");
    expect(raw).not.toContain("tok123");
  });
});

describe("redact URL userinfo con @ sin codificar", () => {
  it.each([
    ["postgresql://u:pa@ss@db/x", "postgresql://u:[REDACTED]@db/x"],
    ["postgresql://u:p@ss@w0rd@db:5432/x", "postgresql://u:[REDACTED]@db:5432/x"],
    [
      "fallo en postgresql://admin:s3cr3t@db:5432/x",
      "fallo en postgresql://admin:[REDACTED]@db:5432/x",
    ],
    [
      "a postgres://a:zz@h y b mysql://b:q@r@h2/d",
      "a postgres://a:[REDACTED]@h y b mysql://b:[REDACTED]@h2/d",
    ],
    ["https://h/path?e=x@y.com", "https://h/path?e=x@y.com"],
  ])("%s", (input, expected) => {
    expect(redact(input)).toBe(expected);
  });
  it("no filtra partes de la contraseña", () => {
    const out = JSON.stringify(redact(new Error("c postgresql://u:p@ss@w0rd@db/x")));
    expect(out).not.toContain("p@ss");
    expect(out).not.toContain("w0rd");
    expect(out).toContain("postgresql://u:[REDACTED]@db/x");
  });
});

describe("logger: claves compuestas, JSON y robustez", () => {
  const S = "SuperSecreto";
  it.each([
    `password='${S}'`,
    `"token": "${S}"`,
    `refreshToken=${S}`,
    `apiKey: ${S}`,
    `x-api-key: ${S}`,
    `private_key=${S}`,
    `{"user":"a","client_secret":"${S}","n":1}`,
  ])("oculta %s", (input) => {
    expect(redactString(input)).not.toContain(S);
  });
  it("mantiene JSON válido al ocultar", () => {
    const out = JSON.parse(redactString(`{"password":"${S}","a":1}`));
    expect(out).toEqual({ password: "[REDACTED]", a: 1 });
  });
  it("no lanza con símbolos, funciones, toJSON que falla ni proxies hostiles", () => {
    const lines: string[] = [];
    const l = createLogger({ sink: (s) => lines.push(s) });
    const hostile = new Proxy(
      {},
      {
        ownKeys: () => {
          throw new Error("boom");
        },
      },
    );
    const ctx = {
      s: Symbol("x"),
      f: () => 1,
      j: {
        toJSON: () => {
          throw new Error("boom");
        },
      },
      hostile,
      n: 10n,
    };
    expect(() => l.error("real", ctx)).not.toThrow();
    const j = JSON.parse(lines[0] ?? "{}");
    expect(j.level).toBe("error");
    expect(j.msg).toBe("real");
    expect(j.n).toBe("10n");
  });
});
