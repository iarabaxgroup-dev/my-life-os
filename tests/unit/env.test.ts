import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "@/core/env";

const valid = {
  DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/db",
  APP_URL: "http://127.0.0.1:3000",
};

function problems(src: Record<string, string | undefined>): string[] {
  try {
    parseEnv(src);
  } catch (e) {
    if (e instanceof EnvValidationError) return e.problems;
    throw e;
  }
  throw new Error("se esperaba EnvValidationError");
}

describe("parseEnv", () => {
  it("acepta una configuración mínima válida y aplica valores por defecto", () => {
    const env = parseEnv(valid);
    expect(env.NODE_ENV).toBe("development");
    expect(env.LAN_ACCESS).toBe(false);
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.DATA_DIR).toBe("./data");
  });

  it("falla con mensaje claro si faltan las obligatorias", () => {
    const p = problems({});
    expect(p.some((x) => x.startsWith("DATABASE_URL"))).toBe(true);
    expect(p.some((x) => x.startsWith("APP_URL"))).toBe(true);
  });

  it("trata las cadenas vacías como ausentes", () => {
    expect(problems({ ...valid, DATABASE_URL: "" })[0]).toMatch(/^DATABASE_URL/);
  });

  it("rechaza valores inválidos", () => {
    expect(problems({ ...valid, DATABASE_URL: "mysql://x" })[0]).toMatch(
      /DATABASE_URL.*postgresql/,
    );
    expect(problems({ ...valid, APP_URL: "no-es-url" })[0]).toMatch(/^APP_URL/);
    expect(problems({ ...valid, APP_URL: "javascript:alert(1)" })[0]).toMatch(/^APP_URL/);
    expect(problems({ ...valid, LOG_LEVEL: "verbose" })[0]).toMatch(/^LOG_LEVEL/);
    expect(problems({ ...valid, TRUSTED_PROXY: "999.1.1.1" })[0]).toMatch(/^TRUSTED_PROXY/);
    expect(problems({ ...valid, LAN_ACCESS: "yes" })[0]).toMatch(/^LAN_ACCESS/);
  });

  it("exige https cuando LAN_ACCESS=true (D-015)", () => {
    expect(problems({ ...valid, LAN_ACCESS: "true" })[0]).toMatch(/APP_URL.*https/);
    expect(
      parseEnv({ ...valid, LAN_ACCESS: "true", APP_URL: "https://mylife.lan" }).LAN_ACCESS,
    ).toBe(true);
  });

  it("PWNED_RANGE_URL solo admite el host oficial o un doble local", () => {
    expect(parseEnv(valid).PWNED_RANGE_URL).toBe("https://api.pwnedpasswords.com/range");
    expect(
      parseEnv({ ...valid, NODE_ENV: "test", PWNED_RANGE_URL: "http://127.0.0.1:9/range" })
        .PWNED_RANGE_URL,
    ).toBe("http://127.0.0.1:9/range");
    expect(
      problems({
        ...valid,
        NODE_ENV: "production",
        PWNED_RANGE_URL: "https://evil.example/range",
      })[0],
    ).toMatch(/^PWNED_RANGE_URL/);
    expect(
      problems({
        ...valid,
        NODE_ENV: "production",
        PWNED_RANGE_URL: "http://127.0.0.1:9/range",
      })[0],
    ).toMatch(/^PWNED_RANGE_URL/);
    const leaked = "https://user:secreto-de-url@evil.example/range";
    expect(problems({ ...valid, PWNED_RANGE_URL: leaked }).join("\n")).not.toContain(
      "secreto-de-url",
    );
  });

  it("nunca incluye los valores en el mensaje de error", () => {
    const secret = "mysql://admin:SuperSecreta123@host/db";
    let msg = "";
    try {
      parseEnv({ ...valid, DATABASE_URL: secret });
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toContain("DATABASE_URL");
    expect(msg).not.toContain("SuperSecreta123");
  });
});
