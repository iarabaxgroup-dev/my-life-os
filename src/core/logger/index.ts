export type LogLevel = "debug" | "info" | "warn" | "error";
const LEVELS = new Map<LogLevel, number>([
  ["debug", 10],
  ["info", 20],
  ["warn", 30],
  ["error", 40],
]);
const rank = (l: LogLevel): number => LEVELS.get(l) ?? 20;

// Palabras sensibles compartidas por la redacción de claves de objeto y de texto libre.
// Se buscan como subcadena, así que cubren claves compuestas con prefijos/sufijos
// (`access_token`, `client_secret`, `DB_PASSWORD`, `refreshToken`, `x-api-key`...).
const SENSITIVE_WORDS =
  "pass(?:word|wd)?|pwd|secret|token|cookie|authorization|api[-_]?key|session|credential|private[-_]?key|private|database_url|recovery|otp";
const SENSITIVE_KEY = new RegExp(SENSITIVE_WORDS, "i");
const REDACTED = "[REDACTED]";
const MAX_DEPTH = 6;

// Greedy within the authority (stops at whitespace or `/`) so it cuts at the LAST `@`:
// covers passwords with an unencoded `@` (e.g. `u:p@ss@db`) and URLs without user (`://:p@db`).
const URL_CREDENTIALS = /(\w+:\/\/[^:/\s@]*:)[^\s/]+@/g;
const AUTH_SCHEME = /\b(Bearer|Basic|Digest)\s+[^\s"',;]+/gi;
// Clave (con prefijos/sufijos `_ - .` o camelCase), comilla opcional de cierre de clave JSON,
// separador `=`/`:` y valor sin comillas, entre comillas dobles o simples.
const KEY_VALUE = new RegExp(
  `([\\w.-]*(?:${SENSITIVE_WORDS})[\\w.-]*)(["']?\\s*[=:]\\s*(?:(?:Bearer|Basic|Digest)\\s+)?)("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|[^\\s"',;&}]+)`,
  "gi",
);

/** Oculta credenciales en texto libre (URLs con usuario:clave, Bearer/Basic y clave=valor). */
export function redactString(value: string): string {
  return value
    .replace(URL_CREDENTIALS, `$1${REDACTED}@`)
    .replace(AUTH_SCHEME, `$1 ${REDACTED}`)
    .replace(KEY_VALUE, (_m, key: string, sep: string, val: string) => {
      if (val === REDACTED || val === "[REDACTED") return `${key}${sep}${val}`;
      const q = val[0] === '"' || val[0] === "'" ? val[0] : "";
      return `${key}${sep}${q}${REDACTED}${q}`;
    });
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
    Reflect.set(
      out,
      k,
      SENSITIVE_KEY.test(k) ? REDACTED : redact(readProp(obj, k), depth + 1, seen),
    );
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
