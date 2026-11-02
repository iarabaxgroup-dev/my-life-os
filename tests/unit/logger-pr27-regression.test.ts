import { describe, expect, it } from "vitest";
import { isSensitiveKey, redact, redactString } from "@/core/logger";

// ALTO del Code Reviewer en el PR #27: ninguna clave que `main` ocultaba puede filtrarse.
// Oráculo: la regex de `main` (b7599fb..826ddcd) copiada tal cual.
const MAIN_SENSITIVE_KEY =
  /pass(?:word|wd)?|pwd|secret|token|cookie|authorization|api[-_]?key|session|credential|private[-_]?key|private|database_url|recovery|otp/i;
const ALLOWED = [
  "passengers",
  "passenger",
  "bypass",
  "compass",
  "tokenizer",
  "secretary",
  "keyboard",
];
const S = "SuperSecreto";

const CR_KEYS = [
  "sessionid",
  "jsessionid",
  "sessionkey",
  "secretkey",
  "dbpass",
  "PGPASS",
  "passcode",
  "totp",
  "otpcode",
  "passwordhash",
];
const CR_LOW = [
  "jwt",
  "privkey",
  "signingKey",
  "encryptionKey",
  "accesskey",
  "authkey",
  "PHPSESSID",
  "sessid",
  "connect.sid",
  "pin",
];

// Corpus: prefijos × núcleos × sufijos, en minúsculas, MAYÚSCULAS, snake, kebab y camelCase.
const PRE = [
  "",
  "db",
  "my",
  "user",
  "x",
  "client",
  "app",
  "old",
  "new",
  "j",
  "pg",
  "access",
  "refresh",
];
const CORE = [
  "pass",
  "password",
  "passwd",
  "pwd",
  "secret",
  "token",
  "cookie",
  "authorization",
  "apikey",
  "api_key",
  "api-key",
  "session",
  "credential",
  "credentials",
  "privatekey",
  "private_key",
  "private",
  "database_url",
  "recovery",
  "otp",
  "totp",
  "passcode",
  "passphrase",
  "sessionid",
];
const SUF = ["", "id", "key", "hash", "code", "s", "value", "_old", "2"];
function variants(p: string, c: string, f: string): string[] {
  const cap = (w: string) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w);
  return [
    p + c + f,
    (p + c + f).toUpperCase(),
    [p, c, f].filter(Boolean).join("_"),
    [p, c, f].filter(Boolean).join("-"),
    p + cap(c) + cap(f),
  ];
}
const corpus = new Set<string>();
for (const p of PRE)
  for (const c of CORE) for (const f of SUF) for (const v of variants(p, c, f)) corpus.add(v);
const mainHidden = [...corpus].filter((k) => MAIN_SENSITIVE_KEY.test(k));

describe("PR #27 ALTO: sin regresión respecto a main", () => {
  it("el corpus es grande y main oculta la mayoría", () => {
    expect(mainHidden.length).toBeGreaterThan(2000);
  });
  it("toda clave del corpus que main ocultaba se sigue ocultando", () => {
    const leaked = mainHidden.filter((k) => !isSensitiveKey(k));
    expect(leaked).toEqual([]);
  });
  it.each([...CR_KEYS, ...CR_LOW])("%s se oculta en texto y en objetos", (k) => {
    expect(isSensitiveKey(k)).toBe(true);
    expect(redactString(`${k}=${S}`)).not.toContain(S);
    expect(JSON.stringify(redact({ [k]: S }))).not.toContain(S);
  });
});

describe("PR #27: lista de falsos positivos permitidos", () => {
  it.each(ALLOWED.flatMap((w) => [w, w.toUpperCase(), w.charAt(0).toUpperCase() + w.slice(1)]))(
    "%s queda visible",
    (k) => {
      expect(isSensitiveKey(k)).toBe(false);
      expect(redactString(`${k}=3`)).toBe(`${k}=3`);
    },
  );
  it.each([
    "bypass_token",
    "bypassToken",
    "passenger_password",
    "tokenizer_secret",
    "compass-api-key",
    "secretary_pwd",
    "keyboard_session",
    "passengers_pass",
    "bypasspass",
  ])("la lista nunca gana a otro fragmento sensible: %s", (k) => {
    expect(isSensitiveKey(k)).toBe(true);
    expect(redactString(`${k}=${S}`)).not.toContain(S);
  });
});
