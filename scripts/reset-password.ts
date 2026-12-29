#!/usr/bin/env tsx
/**
 * F1-07: Restablecimiento local de contraseña por consola.
 *
 * Uso:
 *   pnpm exec tsx scripts/reset-password.ts --email usuario@ejemplo.com
 *
 * La nueva contraseña se lee siempre por stdin (sin eco en TTY, o pipe en modo no
 * interactivo). Nunca se admite `--password` para evitar exponerla en `ps` o historial.
 * Respeta `DATABASE_URL` y `PWNED_RANGE_URL` (para dobles locales en pruebas).
 */
import { PrismaClient } from "@prisma/client";
import { ValidationError } from "@/core/errors";
import { HIBP_RANGE_URL, isPasswordBreached } from "@/server/auth/breached-password";
import { resetPasswordViaCli } from "@/server/auth/recovery";

function parseArgs(argv: string[]): { email: string } {
  let email = "";
  for (let i = 0; i < argv.length; i++) {
    // eslint-disable-next-line security/detect-object-injection -- índice acotado por argv.length
    const arg = argv[i] ?? "";
    if (arg === "--password" || arg.startsWith("--password=")) {
      throw new Error(
        "Por seguridad no se acepta --password por argumento CLI. Pasa la contraseña por stdin.",
      );
    }
    if (arg === "--email") {
      email = argv[i + 1] ?? "";
      i++;
      continue;
    }
    if (arg.startsWith("--email=")) {
      email = arg.slice("--email=".length);
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      process.stderr.write(
        "Uso: pnpm exec tsx scripts/reset-password.ts --email <correo>\n" +
          "La nueva contraseña se lee por stdin (sin eco en TTY o pipe).\n",
      );
      process.exit(0);
    }
    throw new Error(`Argumento no reconocido: ${arg}`);
  }
  if (!email.trim()) {
    throw new Error("Falta el argumento obligatorio --email <correo>.");
  }
  return { email };
}

function readHiddenLine(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stderr.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const cleanup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      stdin.off("error", onError);
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\u0003") {
          cleanup();
          process.stderr.write("\n");
          reject(new Error("Cancelado por el usuario."));
          return;
        }
        if (ch === "\r" || ch === "\n") {
          cleanup();
          process.stderr.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        value += ch;
      }
    };
    stdin.on("data", onData);
    stdin.on("error", onError);
  });
}

async function readPasswordFromStdin(): Promise<string> {
  if (process.stdin.isTTY) {
    const first = await readHiddenLine("Nueva contraseña: ");
    const second = await readHiddenLine("Repite la nueva contraseña: ");
    if (first !== second) {
      throw new Error("Las contraseñas no coinciden.");
    }
    return first;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  // Toma la primera línea sin recortar espacios (D-031: doce espacios son válidos).
  const firstLine = raw.split(/\r?\n/, 1)[0] ?? "";
  return firstLine;
}

async function main(): Promise<void> {
  const { email } = parseArgs(process.argv.slice(2));
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL es obligatoria.");
  }
  const newPassword = await readPasswordFromStdin();
  const rangeUrl = process.env.PWNED_RANGE_URL?.trim() || HIBP_RANGE_URL;

  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    const result = await resetPasswordViaCli(
      prisma,
      { email, newPassword },
      {},
      { isBreached: (password) => isPasswordBreached(password, { rangeUrl }) },
    );
    process.stdout.write(
      `Contraseña restablecida para ${result.email}. Sesiones cerradas: ${result.revokedSessions}.\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  if (err instanceof ValidationError) {
    const first = Array.isArray(err.details)
      ? (err.details[0] as { message?: string } | undefined)
      : undefined;
    const detail = first?.message ?? err.message;
    process.stderr.write(`Error de validación: ${detail}\n`);
  } else if (err instanceof Error) {
    process.stderr.write(`Error: ${err.message}\n`);
  } else {
    process.stderr.write("Error inesperado al restablecer la contraseña.\n");
  }
  process.exit(1);
});
