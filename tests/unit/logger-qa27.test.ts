import { describe, expect, it } from "vitest";
import { redactString, redactUnbounded } from "@/core/logger";

// Casos de QA (PR #27, comentario 6583282146). Valores sintéticos.
describe("QA-27-1: claves con pass/pwd/plural pegados siguen ocultas", () => {
  it.each(["DBPASS", "rootpass", "mysqlpwd", "passcode", "secretos", "claves", "credenciales"])(
    "%s=",
    (k) => {
      expect(redactString(`${k}=hunter2XYZ`)).toBe(`${k}=[REDACTED]`);
    },
  );
  it.each(["DB_PASS", "userPass", "JWT_SECRET"])("%s sigue oculta", (k) => {
    expect(redactString(`${k}=hunter2XYZ`)).not.toContain("hunter2XYZ");
  });
  it.each(["passengers", "tokenizer", "bypass", "compass"])("QA-8-10 %s visible", (k) => {
    expect(redactString(`${k}=3`)).toBe(`${k}=3`);
  });
});

describe("QA-27-2: URL cortada en el final de la ventana tras un valor largo", () => {
  const pw = "S3cr3tPassw0rdLONG";
  for (const scheme of ["postgresql", "https"]) {
    it(`${scheme}: cortes de 1 a ${pw.length} caracteres`, () => {
      const head = `password=${"x".repeat(16358)} ${scheme}://u:`;
      // QA: el corte cae dentro de la contraseña (ventana de 16 384 caracteres).
      expect(head.length).toBeGreaterThan(16358);
      for (let cut = 1; cut <= pw.length; cut++) {
        const pad = 16384 - head.length - cut;
        const input = `password=${"x".repeat(16358 + pad)} ${scheme}://u:${pw}@h/db`;
        const out = redactString(input);
        for (let n = 4; n <= pw.length; n++) expect(out).not.toContain(pw.slice(0, n));
      }
    });
  }
  it("entrada exacta de QA", () => {
    const out = redactString(`password=${"x".repeat(16358)} postgresql://u:${pw}@h/db`);
    expect(out).not.toContain("S3cr");
    expect(out).toContain("postgresql://u:[REDACTED]");
  });
});

// Cabeceras PEM montadas por partes para que gitleaks no las tome por una clave real.
const B = "-----BEGIN ";
const PK = "PRIVATE KEY-----";

describe("BAJO de QA cubiertos", () => {
  it.each(["jwt", "pin", "access_key"])("%s=", (k) => {
    expect(redactString(`${k}=hunter2XYZ`)).not.toContain("hunter2XYZ");
  });
  it("bloque PEM de clave privada", () => {
    const body = "MIIEvFAKEFAKEFAKE";
    const pem = `${B}${PK}\n${body}\n-----END ${PK}`;
    expect(redactString(pem)).toBe(`${B}${PK}[REDACTED]-----END ${PK}`);
    expect(redactString(`x ${B}RSA ${PK}\n${body}`)).not.toContain(body);
    expect(redactString("-----BEGIN CERTIFICATE-----\nabc")).toContain("abc");
  });
  it("PEM y URL colgante sin ReDoS", () => {
    const t = performance.now();
    redactUnbounded("-----BEGIN ".repeat(20_000));
    redactUnbounded((B + PK).repeat(5_000));
    redactString("a://u:".repeat(5_000) + "x".repeat(20_000));
    expect(performance.now() - t).toBeLessThan(200);
  });
});
