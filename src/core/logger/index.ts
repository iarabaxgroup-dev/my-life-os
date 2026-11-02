export type LogLevel = "debug" | "info" | "warn" | "error";
const LEVELS = new Map<LogLevel, number>([
  ["debug", 10],
  ["info", 20],
  ["warn", 30],
  ["error", 40],
]);
const rank = (l: LogLevel): number => LEVELS.get(l) ?? 20;

const SENSITIVE_KEY =
  /pass(word)?|secret|token|cookie|authorization|api[-_]?key|session|credential|private|database_url|recovery|otp/i;
const REDACTED = "[REDACTED]";
const MAX_DEPTH = 6;

// Greedy within the authority (stops at whitespace or `/`) so it cuts at the LAST `@`:
// covers passwords with an unencoded `@` (e.g. `u:p@ss@db`).
const URL_CREDENTIALS = /(\w+:\/\/[^:/\s]+:)[^\s/]+@/g;
const BEARER = /\b(Bearer)\s+[^\s"',;]+/gi;
const KEY_VALUE = /\b(pass(?:word)?|secret|token|api[-_]?key)(\s*[=:]\s*)[^\s"',;&]+/gi;

/** Oculta credenciales en texto libre (URLs con usuario:clave, Bearer y clave=valor). */
export function redactString(value: string): string {
  return value
    .replace(URL_CREDENTIALS, `$1${REDACTED}@`)
    .replace(BEARER, `$1 ${REDACTED}`)
    .replace(KEY_VALUE, `$1$2${REDACTED}`);
}

/**
 * Sustituye valores de claves sensibles y credenciales embebidas en texto.
 * Los Error se serializan con message, stack y cause también ocultados
 * (el stack repite el mensaje). Soporta ciclos y limita la profundidad.
 */
export function redact(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (typeof value === "string") return redactString(value);
  if (value === null || typeof value !== "object") return value;
  if (depth > MAX_DEPTH) return "[MaxDepth]";
  if (seen.has(value)) return "[Circular]";
  seen.add(value);
  try {
    if (value instanceof Error) {
      const out: Record<string, unknown> = {
        name: value.name,
        message: redactString(value.message),
      };
      if (typeof value.stack === "string") out.stack = redactString(value.stack);
      if (value.cause !== undefined) out.cause = redact(value.cause, depth + 1, seen);
      const extra = Object.entries(value)
        .filter(([k]) => !Object.hasOwn(out, k))
        .map(([k, v]) => [k, SENSITIVE_KEY.test(k) ? REDACTED : redact(v, depth + 1, seen)]);
      Object.assign(out, Object.fromEntries(extra));
      return out;
    }
    if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1, seen));
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        SENSITIVE_KEY.test(k) ? REDACTED : redact(v, depth + 1, seen),
      ]),
    );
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
    const entry = redact({ ...bindings, ...ctx }) as Record<string, unknown>;
    sink(
      JSON.stringify({ time: new Date().toISOString(), level, msg: redact(msg), ...entry }),
      level,
    );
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
