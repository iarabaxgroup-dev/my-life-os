import { describe, expect, it } from "vitest";
import { createLogger, redact } from "@/core/logger";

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
