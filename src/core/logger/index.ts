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

/** Sustituye valores de claves sensibles y credenciales embebidas en URLs. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return "[MaxDepth]";
  if (typeof value === "string")
    return value.replace(/(\w+:\/\/[^:/\s]+:)[^@\s]+@/g, `$1${REDACTED}@`);
  if (value instanceof Error) {
    return { name: value.name, message: redact(value.message, depth + 1), stack: value.stack };
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        SENSITIVE_KEY.test(k) ? REDACTED : redact(v, depth + 1),
      ]),
    );
  }
  return value;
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
