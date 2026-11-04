import { describe, expect, it } from "vitest";
import {
  MAX_STRING_LENGTH,
  isSensitiveKey,
  redact,
  redactString,
  redactUnbounded,
} from "@/core/logger";

// Issue #20: huecos de redacción del logger. Valores falsos, solo para tests.
const S = "SuperSecreto";

describe("issue #20: truncado a 8 KB no filtra secretos partidos", () => {
  it("URL con credenciales cortada justo en el límite", () => {
    for (let off = 1; off <= 40; off++) {
      const prefix = "x".repeat(MAX_STRING_LENGTH - off);
      const out = redactString(`${prefix}postgresql://usuario:${S}${S}@db/x`);
      expect(out.endsWith("…[truncated]")).toBe(true);
      expect(out).not.toMatch(/Super|Secreto|uperS/);
      expect(out.length).toBeLessThanOrEqual(MAX_STRING_LENGTH + "…[truncated]".length);
    }
  });
  it("clave=valor cortado en el límite", () => {
    for (let off = 1; off <= 30; off++) {
      const out = redactString(
        "x ".repeat(MAX_STRING_LENGTH).slice(0, MAX_STRING_LENGTH - off) + `password=${S}${S}`,
      );
      expect(out).not.toMatch(/Super|ecreto/);
    }
  });
  it("Bearer cortado en el límite", () => {
    const out = redactString("y".repeat(MAX_STRING_LENGTH - 10) + ` Bearer ${S}`);
    expect(out).not.toMatch(/Supe/);
  });
});

describe("issue #20: separadores", () => {
  it.each([`password=\n${S}`, `password:\r\n  ${S}`, `token:\n\n\t${S}`, `"secret":\n  "${S}"`])(
    "valor en la línea siguiente: %j",
    (input) => {
      expect(redactString(input)).not.toContain(S);
    },
  );
  it.each([17, 100, 5000])("%i espacios entre clave y valor", (n) => {
    const sp = " ".repeat(n);
    expect(redactString(`password${sp}=${sp}${S}`)).not.toContain(S);
    expect(redactString(`token:${sp}${S}`)).not.toContain(S);
    expect(redactString(`"api_key"${sp}:${sp}"${S}"`)).not.toContain(S);
  });
  it.each([
    `token%3D${S}`,
    `token%3d${S}`,
    `https://x/cb?state=1%26access_token%3D${S}%26a%3D1`,
    `password%3A${S}`,
  ])("valores codificados en URL: %s", (input) => {
    expect(redactString(input)).not.toContain(S);
  });
});

describe("issue #20: claves en español", () => {
  it.each([
    `contraseña=${S}`,
    `Contraseña: ${S}`,
    `CONTRASEÑA=${S}`,
    `contrasena=${S}`,
    `nueva_contraseña=${S}`,
    `{"contraseña":"${S}"}`,
    `clave_secreta=${S}`,
    `secreto: ${S}`,
  ])("oculta %s", (input) => {
    expect(redactString(input)).not.toContain(S);
  });
  it("en objetos", () => {
    expect(JSON.stringify(redact({ contraseña: S, credenciales: { a: S } }))).not.toContain(S);
  });
});

describe("issue #20 / QA-8-10: sin falsos positivos", () => {
  it.each([
    "passengers=3",
    "tokenizer=bpe",
    "secretary=Ana",
    "compass=north",
    "bypass=yes",
    "passenger=1",
    "keyboard=es",
  ])("no oculta %s", (input) => {
    expect(redactString(input)).toBe(input);
  });
  it("objetos con claves inofensivas", () => {
    expect(redact({ passengers: 3, tokenizer: "bpe", keyboard: "es" })).toEqual({
      passengers: 3,
      tokenizer: "bpe",
      keyboard: "es",
    });
  });
  it.each([
    ["password", true],
    ["DB_PASSWORD", true],
    ["DBPASSWORD", true],
    ["dbpassword", true],
    ["access_token", true],
    ["refreshToken", true],
    ["csrftoken", true],
    ["x-api-key", true],
    ["apiKey", true],
    ["API_KEY", true],
    ["client_secret", true],
    ["private_key", true],
    ["DATABASE_URL", true],
    ["recoveryCode", true],
    ["sessionToken", true],
    ["authorization", true],
    ["pwd", true],
    ["contraseña", true],
    ["passengers", false],
    ["tokenizer", false],
    ["secretary", false],
    ["apiVersion", false],
    ["bypass_token", true],
    ["passengerToken", true],
    ["keyName", false],
  ] as const)("isSensitiveKey(%s) = %s", (k, exp) => {
    expect(isSensitiveKey(k)).toBe(exp);
  });
});

describe("issue #20: patrones nuevos sin ReDoS", () => {
  const MAX_MS = 200;
  const N = 100_000;
  const cases: [string, string][] = [
    ["espacios sin separador", "password" + " ".repeat(N)],
    ["espacios tras =", "password=" + " ".repeat(N)],
    ["saltos de línea tras :", "token:" + "\n".repeat(N)],
    ["clave larga + espacios", "a".repeat(N) + " ".repeat(N) + "x"],
    ["claves cortas + espacios", "a ".repeat(N)],
    ["muchos %3D", "token%3D".repeat(N / 8)],
    ["% sueltos", "token%3".repeat(N / 7)],
    ["ñ repetida", "ñ".repeat(N)],
    ["contraseña= repetida", "contraseña=".repeat(N / 11)],
    ["camelCase largo", "aB".repeat(N)],
    ["mayúsculas largas", "A".repeat(N) + "a="],
    ["clave= repetida sin valor", "token=\n".repeat(N / 7)],
  ];
  it.each(cases)("%s", (_n, input) => {
    const t = performance.now();
    redactUnbounded(input);
    redactString(input);
    expect(performance.now() - t).toBeLessThan(MAX_MS);
  });
});
