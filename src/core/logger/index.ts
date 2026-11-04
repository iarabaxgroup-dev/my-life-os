export type LogLevel = "debug" | "info" | "warn" | "error";
const LEVELS = new Map<LogLevel, number>([
  ["debug", 10],
  ["info", 20],
  ["warn", 30],
  ["error", 40],
]);
const rank = (l: LogLevel): number => LEVELS.get(l) ?? 20;

// Claves sensibles (issue #20, QA-8-10 y ALTO del CR en el PR #27). Falla del lado de
// ocultar: se buscan FRAGMENTOS como subcadena (igual que en `main`, ampliado), de modo que
// `sessionid`, `dbpass`, `PGPASS`, `totp` o `passwordhash` se siguen ocultando. Para los
// falsos positivos conocidos se quitan antes de la clave unas pocas palabras inofensivas
// exactas (ALLOWLIST); si queda otro fragmento sensible (`bypass_token`), se oculta igual.
// Fragmentos: pass, pwd, secret, token, cookie, auth, session, sessid, credential/credencial,
// otp, jwt, api-key, private, privkey, access/signing/encryption-key, database-url, recovery,
// contraseña/contrasena, clave(s), secreto(s), credenciales; `sid` y `pin` solo como palabra.
const SENSITIVE_FRAGMENTS =
  /pass|pwd|secret|token|cookie|auth|session|sessid|credential|credencial|otp|jwt|api[-_.]?key|private|privkey|(?:access|signing|encryption)[-_.]?key|database[-_.]?url|recovery|contraseña|contrasena|clave|secreto|(?:^|[^\p{L}\p{N}])(?:sid|pin)(?:$|[^\p{L}\p{N}])/iu;
const ALLOWLIST = /passengers?|bypass|compass|tokenizer|secretary|keyboard/giu;
const REDACTED = "[REDACTED]";
const MAX_DEPTH = 6;

/** ¿Es sensible esta clave? Exportada para tests. Coste lineal en la longitud de la clave. */
export function isSensitiveKey(rawKey: string): boolean {
  // Solo cuenta el final de una clave enorme (la clave real va pegada al separador).
  const key = rawKey.length > MAX_KEY_LENGTH ? rawKey.slice(-MAX_KEY_LENGTH) : rawKey;
  // Las palabras permitidas se sustituyen por un separador: no pueden unir dos trozos.
  return SENSITIVE_FRAGMENTS.test(key.replace(ALLOWLIST, " "));
}

/** Longitud máxima de una cadena antes de redactarla; el resto se trunca (anti-DoS). */
export const MAX_STRING_LENGTH = 8192;
const TRUNCATED = "…[truncated]";
const MAX_KEY_LENGTH = 64;
const MAX_VALUE_LENGTH = 4096;
// Margen que se redacta más allá del corte para que ningún secreto quede partido (issue #20):
// cubre la autoridad de URL más larga (32 + 256 + 2048) y un valor entrecomillado completo.
const REDACT_LOOKAHEAD = 2 * MAX_VALUE_LENGTH;

// Todas las expresiones tienen cuantificadores acotados o clases disjuntas: coste lineal
// (como mucho constante × longitud), sin backtracking polinómico (ReDoS, QA-8-9).
// Sin `\b` inicial: un esquema pegado a texto previo (`xpostgresql://`) también se detecta.
// Esquema acotado + autoridad; greedy hasta el ÚLTIMO `@` de la autoridad (contraseñas con `@`).
const URL_CREDENTIALS = /([A-Za-z][\w+.-]{0,31}:\/\/[^:/\s@]{0,256}:)[^\s/]{1,2048}@/g;
const AUTH_SCHEME = /\b(Bearer|Basic|Digest)\s{1,16}[^\s"',;]+/gi;
// Clave candidata (letras Unicode, p. ej. `contraseña`). Sin cota superior pero sin
// solapamiento: cada carácter se visita una vez; el separador se analiza en código.
const KEY = /[\p{L}\p{N}_.-]+/gu;
// Separador anclado tras la clave: `=`, `:` o su forma codificada en URL (`%3D`, `%3A`).
const SEP = /(?:[=:]|%3[DdAa])/y;
// Valor (anclado con /y en la posición tras el separador): esquema opcional y
// cadena entre comillas o tramo sin delimitadores, todo acotado.
const VALUE = new RegExp(
  `((?:Bearer|Basic|Digest)[ \\t]{1,16})?("(?:[^"\\\\]|\\\\.){0,${MAX_VALUE_LENGTH}}"?|'(?:[^'\\\\]|\\\\.){0,${MAX_VALUE_LENGTH}}'?|[^\\s"',;&}]+)`,
  "iy",
);

const isBlank = (c: string) => c === " " || c === "\t";
const isSpace = (c: string) => isBlank(c) || c === "\n" || c === "\r";

function redactKeyValues(value: string): string {
  let out = "";
  let last = 0;
  KEY.lastIndex = 0;
  for (let m = KEY.exec(value); m !== null; m = KEY.exec(value)) {
    let i = m.index + m[0].length;
    const quote = value.charAt(i);
    if (quote === '"' || quote === "'") i++;
    // Espacios entre clave y separador, sin límite fijo (issue #20).
    while (isBlank(value.charAt(i))) i++;
    SEP.lastIndex = i;
    const sep = SEP.exec(value);
    if (sep === null) {
      KEY.lastIndex = Math.max(KEY.lastIndex, i);
      continue;
    }
    i += sep[0].length;
    // Tras el separador se admite el valor en la línea siguiente (YAML, .env multilínea).
    while (isSpace(value.charAt(i))) i++;
    KEY.lastIndex = i;
    if (!isSensitiveKey(m[0])) continue;
    const valStart = i;
    VALUE.lastIndex = valStart;
    const v = VALUE.exec(value);
    if (v === null) continue;
    const scheme = v[1] ?? "";
    const val = v[2] ?? "";
    let end = VALUE.lastIndex;
    const q = val[0] === '"' || val[0] === "'" ? val[0] : "";
    if (q && (val.length < 2 || !val.endsWith(q))) {
      // Comillas sin cerrar dentro del límite: oculta hasta la comilla de cierre o el final.
      const close = value.indexOf(q, end);
      end = close === -1 ? value.length : close + 1;
    }
    KEY.lastIndex = end;
    if (val === REDACTED || val === "[REDACTED") continue;
    out += value.slice(last, valStart) + scheme + q + REDACTED + q;
    last = end;
  }
  return last === 0 ? value : out + value.slice(last);
}

// Bloques PEM de clave privada: se oculta el cuerpo entre BEGIN y END (o hasta el final).
function redactPemBlocks(value: string): string {
  let out = "";
  let last = 0;
  let from = 0;
  for (;;) {
    const begin = value.indexOf("-----BEGIN ", from);
    if (begin === -1) break;
    const headEnd = value.indexOf("-----", begin + 11);
    if (headEnd === -1 || headEnd - begin > 64) {
      from = begin + 11;
      continue;
    }
    const label = value.slice(begin + 11, headEnd);
    const bodyStart = headEnd + 5;
    if (!label.includes("PRIVATE KEY")) {
      from = bodyStart;
      continue;
    }
    const end = value.indexOf("-----END", bodyStart);
    const bodyEnd = end === -1 ? value.length : end;
    out += value.slice(last, bodyStart) + REDACTED;
    last = bodyEnd;
    from = end === -1 ? value.length : end + 8;
  }
  return last === 0 ? value : out + value.slice(last);
}

/** Redacción sin límite de longitud (exportada para probar la linealidad de las regex). */
export function redactUnbounded(value: string): string {
  return redactKeyValues(
    redactPemBlocks(value)
      .replace(URL_CREDENTIALS, `$1${REDACTED}@`)
      .replace(AUTH_SCHEME, `$1 ${REDACTED}`),
  );
}

const URL_BREAK = /[\s/@]/;

/**
 * Cierre a prueba de fallos del corte (QA-27-2): si la ventana termina dentro de una URL
 * con `esquema://usuario:` cuya `@` quedó fuera, se oculta desde los `:` hasta el final.
 */
function redactDanglingUrlCredentials(value: string): string {
  const p = value.lastIndexOf("://");
  if (p === -1) return value;
  const tail = value.slice(p + 3);
  const colon = tail.indexOf(":");
  if (colon === -1 || URL_BREAK.test(tail)) return value;
  return value.slice(0, p + 3 + colon + 1) + REDACTED;
}

/**
 * Oculta credenciales en texto libre (URLs con usuario:clave, Bearer/Basic y clave=valor).
 * Primero redacta (con un margen tras el corte) y después trunca, para que un secreto
 * partido por el límite no deje ver su principio (issue #20). Si el margen termina dentro
 * de una URL con credenciales sin cerrar, también se oculta (QA-27-2).
 */
export function redactString(value: string, maxLength = MAX_STRING_LENGTH): string {
  if (value.length <= maxLength) return redactUnbounded(value);
  const redacted = redactDanglingUrlCredentials(
    redactUnbounded(value.slice(0, maxLength + REDACT_LOOKAHEAD)),
  );
  if (redacted.length <= maxLength) return redacted + TRUNCATED;
  return redacted.slice(0, maxLength) + TRUNCATED;
}

function readProp(obj: object, key: string): unknown {
  try {
    return Reflect.get(obj, key) as unknown;
  } catch {
    return "[Getter threw]";
  }
}

function redactEntries(
  obj: object,
  out: Record<string, unknown>,
  depth: number,
  seen: WeakSet<object>,
): Record<string, unknown> {
  for (const k of Object.keys(obj)) {
    if (Object.hasOwn(out, k)) continue;
    Reflect.set(out, k, isSensitiveKey(k) ? REDACTED : redact(readProp(obj, k), depth + 1, seen));
  }
  return out;
}

/**
 * Sustituye valores de claves sensibles y credenciales embebidas en texto.
 * Los Error se serializan con message, stack y cause también ocultados
 * (el stack repite el mensaje). Soporta ciclos, limita la profundidad y nunca lanza:
 * BigInt, símbolos, funciones, getters que fallan o proxies hostiles se sustituyen por marcadores.
 */
export function redact(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (typeof value === "string") return redactString(value);
  if (typeof value === "bigint") return `${value.toString()}n`;
  if (typeof value === "symbol") return value.toString();
  if (typeof value === "function") return "[Function]";
  if (value === null || typeof value !== "object") return value;
  if (depth > MAX_DEPTH) return "[MaxDepth]";
  if (seen.has(value)) return "[Circular]";
  seen.add(value);
  try {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
    }
    if (value instanceof Error) {
      const name = readProp(value, "name");
      const message = readProp(value, "message");
      const stack = readProp(value, "stack");
      const cause = readProp(value, "cause");
      const out: Record<string, unknown> = {
        name: typeof name === "string" ? name : "Error",
        message:
          typeof message === "string" ? redactString(message) : redact(message, depth + 1, seen),
      };
      if (typeof stack === "string") out.stack = redactString(stack);
      if (cause !== undefined) out.cause = redact(cause, depth + 1, seen);
      if (value instanceof AggregateError) {
        const errs = readProp(value, "errors");
        if (Array.isArray(errs)) out.errors = redact(errs, depth + 1, seen);
      }
      return redactEntries(value, out, depth, seen);
    }
    if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1, seen));
    return redactEntries(value, {}, depth, seen);
  } catch {
    return "[Unserializable]";
  } finally {
    seen.delete(value);
  }
}

export interface Logger {
  debug(msg: string, ctx?: Record<string, unknown>): void;
  info(msg: string, ctx?: Record<string, unknown>): void;
  warn(msg: string, ctx?: Record<string, unknown>): void;
  error(msg: string, ctx?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

type Sink = (line: string, level: LogLevel) => void;

const defaultSink: Sink = (line, level) => {
  (level === "error" || level === "warn" ? process.stderr : process.stdout).write(line + "\n");
};

/** Logger JSON estructurado (una línea por evento), sin dependencias. */
export function createLogger(
  opts: { level?: LogLevel; bindings?: Record<string, unknown>; sink?: Sink } = {},
): Logger {
  const min = rank(opts.level ?? "info");
  const bindings = opts.bindings ?? {};
  const sink = opts.sink ?? defaultSink;
  const log = (level: LogLevel, msg: string, ctx?: Record<string, unknown>) => {
    if (rank(level) < min) return;
    let line: string;
    try {
      // Los campos reservados (time/level/msg) no se pueden sobrescribir desde el contexto.
      const out: Record<string, unknown> = {
        time: new Date().toISOString(),
        level,
        msg: redact(msg),
      };
      const entry = redact({ ...bindings, ...ctx });
      if (entry && typeof entry === "object") {
        for (const [k, v] of Object.entries(entry))
          if (!Object.hasOwn(out, k)) Reflect.set(out, k, v);
      }
      line = JSON.stringify(out);
    } catch {
      // El log nunca debe lanzar ni tapar el error original.
      line = JSON.stringify({
        time: new Date().toISOString(),
        level,
        msg: typeof msg === "string" ? redactString(msg) : "[Unserializable]",
        logError: "[Unserializable context]",
      });
    }
    try {
      sink(line, level);
    } catch {
      /* un sink que falla no debe propagar */
    }
  };
  return {
    debug: (m, c) => log("debug", m, c),
    info: (m, c) => log("info", m, c),
    warn: (m, c) => log("warn", m, c),
    error: (m, c) => log("error", m, c),
    child: (b) => createLogger({ ...opts, bindings: { ...bindings, ...b } }),
  };
}

const envLevel = process.env.LOG_LEVEL;
export const logger = createLogger({
  level: envLevel && LEVELS.has(envLevel as LogLevel) ? (envLevel as LogLevel) : "info",
});
