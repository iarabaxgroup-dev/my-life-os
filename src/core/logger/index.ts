export type LogLevel = "debug" | "info" | "warn" | "error";
const LEVELS = new Map<LogLevel, number>([
  ["debug", 10],
  ["info", 20],
  ["warn", 30],
  ["error", 40],
]);
const rank = (l: LogLevel): number => LEVELS.get(l) ?? 20;

// Claves sensibles (issue #20 / QA-8-10). Ya no se buscan como subcadena (`passengers`,
// `tokenizer` o `secretary` daban falsos positivos): la clave se parte en palabras
// (`_`, `-`, `.`, camelCase) y es sensible si una palabra, o dos palabras seguidas unidas
// (`api`+`key`), están en la lista, o si la clave entera termina en una palabra larga
// conocida (`dbpassword`, `csrftoken`). Incluye claves en español con y sin acento.
const SENSITIVE_WORDS = new Set([
  "pass",
  "password",
  "passwords",
  "passwd",
  "passphrase",
  "pwd",
  "secret",
  "secrets",
  "token",
  "tokens",
  "cookie",
  "cookies",
  "authorization",
  "auth",
  "apikey",
  "session",
  "credential",
  "credentials",
  "privatekey",
  "private",
  "databaseurl",
  "recovery",
  "otp",
  "contraseña",
  "contrasena",
  "contraseñas",
  "contrasenas",
  "clave",
  "secreto",
  "credencial",
  "credenciales",
]);
// Sufijos para claves sin separadores (`DBPASSWORD`, `csrftoken`, `mycontraseña`).
const SENSITIVE_SUFFIXES = [
  "password",
  "passwd",
  "passphrase",
  "secret",
  "token",
  "cookie",
  "apikey",
  "privatekey",
  "credential",
  "credentials",
  "authorization",
  "contraseña",
  "contrasena",
];
const KEY_WORD = /\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{N}+/gu;
const REDACTED = "[REDACTED]";
const MAX_DEPTH = 6;

/** ¿Es sensible esta clave? Exportada para tests. Coste lineal en la longitud de la clave. */
export function isSensitiveKey(rawKey: string): boolean {
  let key = rawKey;
  if (key.length > MAX_KEY_LENGTH) {
    // Solo cuentan las últimas palabras completas (la clave real va pegada al separador).
    key = key.slice(-MAX_KEY_LENGTH);
    const cut = key.search(/[_.\-\s]/);
    key = cut === -1 ? key : key.slice(cut + 1);
  }
  const words = (key.match(KEY_WORD) ?? []).map((w) => w.toLowerCase());
  let prev = "";
  for (const w of words) {
    if (SENSITIVE_WORDS.has(w) || (prev && SENSITIVE_WORDS.has(prev + w))) return true;
    prev = w;
  }
  const joined = words.join("");
  return SENSITIVE_SUFFIXES.some((s) => joined.endsWith(s));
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

/** Redacción sin límite de longitud (exportada para probar la linealidad de las regex). */
export function redactUnbounded(value: string): string {
  return redactKeyValues(
    value.replace(URL_CREDENTIALS, `$1${REDACTED}@`).replace(AUTH_SCHEME, `$1 ${REDACTED}`),
  );
}

/**
 * Oculta credenciales en texto libre (URLs con usuario:clave, Bearer/Basic y clave=valor).
 * Primero redacta (con un margen tras el corte) y después trunca, para que un secreto
 * partido por el límite no deje ver su principio (issue #20).
 */
export function redactString(value: string, maxLength = MAX_STRING_LENGTH): string {
  if (value.length <= maxLength) return redactUnbounded(value);
  const redacted = redactUnbounded(value.slice(0, maxLength + REDACT_LOOKAHEAD));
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
