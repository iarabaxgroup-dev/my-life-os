import { spawn } from "node:child_process";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RateLimitError, UnauthenticatedError, ValidationError } from "@/core/errors";
import { loginUser } from "@/server/auth/login";
import {
  countUnusedRecoveryCodes,
  INVALID_RECOVERY,
  normalizeRecoveryCode,
  RECOVERY_CODE_COUNT,
  recoverWithCode,
  regenerateRecoveryCodes,
  resetPasswordViaCli,
} from "@/server/auth/recovery";
import { hashPassword } from "@/server/auth/password";
import { createSession, readSession } from "@/server/auth/session";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";
import { startPwnedStub, type PwnedStub } from "../helpers/pwned-stub";

const NEVER_BREACHED = { isBreached: async () => false };
const BREACHED_PASSWORD = "contraseña-filtrada-f107-test";

function runResetCli(
  args: string[],
  stdinText: string,
  env: Record<string, string>,
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const tsxBin = path.resolve("node_modules/.bin/tsx");
    const child = spawn(tsxBin, [path.resolve("scripts/reset-password.ts"), ...args], {
      env: { ...process.env, ...env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
    child.stdin.write(stdinText);
    child.stdin.end();
  });
}

describe("F1-07 recuperación: códigos de un uso + CLI reset-password", () => {
  let db: TestDatabase;
  let prisma: PrismaClient;
  let pwned: PwnedStub;

  beforeAll(async () => {
    db = await startTestDatabase();
    pwned = await startPwnedStub([BREACHED_PASSWORD]);
    prisma = new PrismaClient({ datasourceUrl: db.url });
  }, 60_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await pwned?.stop();
    await db?.stop();
  });

  beforeEach(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.rateLimit.deleteMany();
    await prisma.recoveryCode.deleteMany();
    await prisma.session.deleteMany();
    await prisma.space.deleteMany();
    await prisma.user.deleteMany();
  });

  async function seedOwner(email = "owner@ejemplo.com", password = "clave inicial de prueba") {
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        passwordNormalization: "nfc",
        displayName: "Owner",
        instanceRole: "admin",
      },
    });
    const s1 = await createSession(prisma, { userId: user.id, ip: "127.0.0.1", userAgent: "ua-1" });
    const s2 = await createSession(prisma, { userId: user.id, ip: "127.0.0.1", userAgent: "ua-2" });
    return { user, password, sessions: [s1, s2] };
  }

  it("regenera 10 códigos Argon2id, invalida los anteriores y no expone códigos en AuditLog", async () => {
    const { user, password } = await seedOwner();

    const first = await regenerateRecoveryCodes(
      prisma,
      user.id,
      { currentPassword: password },
      { ip: "10.0.0.1" },
    );
    expect(first.codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(await countUnusedRecoveryCodes(prisma, user.id)).toBe(RECOVERY_CODE_COUNT);

    // Almacenados siempre como Argon2id ($argon2id$), nunca en claro ni SHA-256 plano
    const stored = await prisma.recoveryCode.findMany({ where: { userId: user.id } });
    expect(stored).toHaveLength(RECOVERY_CODE_COUNT);
    for (const row of stored) {
      expect(row.codeHash.startsWith("$argon2id$")).toBe(true);
      expect(first.codes).not.toContain(row.codeHash);
    }

    // AuditLog nunca contiene códigos ni hashes
    const logs = await prisma.auditLog.findMany({
      where: { action: "auth.recovery_codes.generated" },
    });
    expect(logs).toHaveLength(1);
    const serializedLog = JSON.stringify(logs[0]);
    for (const code of first.codes) {
      expect(serializedLog).not.toContain(code);
      expect(serializedLog).not.toContain(normalizeRecoveryCode(code));
    }

    // Regenerar invalida los anteriores
    const second = await regenerateRecoveryCodes(
      prisma,
      user.id,
      { currentPassword: password },
      { ip: "10.0.0.1" },
    );
    expect(await countUnusedRecoveryCodes(prisma, user.id)).toBe(RECOVERY_CODE_COUNT);
    await expect(
      recoverWithCode(
        prisma,
        {
          email: user.email,
          recoveryCode: first.codes[0]!,
          newPassword: "nueva clave de prueba uno",
        },
        { ip: "10.0.0.2" },
        NEVER_BREACHED,
      ),
    ).rejects.toThrowError(INVALID_RECOVERY);

    // Y un código del nuevo lote sí funciona
    const ok = await recoverWithCode(
      prisma,
      {
        email: user.email,
        recoveryCode: second.codes[0]!,
        newPassword: "nueva clave de prueba uno",
      },
      { ip: "10.0.0.2" },
      NEVER_BREACHED,
    );
    expect(ok.userId).toBe(user.id);
  });

  it("acepta normalización (minúsculas/espacios/sin guiones), invalida sesiones y respeta NFC", async () => {
    const { user, password, sessions } = await seedOwner();
    const { codes } = await regenerateRecoveryCodes(
      prisma,
      user.id,
      { currentPassword: password },
      { ip: "10.0.0.1" },
    );

    const messyCode = `  ${codes[3]!.toLowerCase().replaceAll("-", "  ")}  `;
    // NFD ("cafe\u0301-nueva-clave-999") debe normalizarse a NFC
    const nfdPassword = "cafe\u0301-nueva-clave-999";
    const nfcPassword = "caf\u00e9-nueva-clave-999";

    const result = await recoverWithCode(
      prisma,
      { email: "  OWNER@EJEMPLO.COM ", recoveryCode: messyCode, newPassword: nfdPassword },
      { ip: "10.0.0.2" },
      NEVER_BREACHED,
    );
    expect(result.revokedSessions).toBe(2);
    expect(await countUnusedRecoveryCodes(prisma, user.id)).toBe(RECOVERY_CODE_COUNT - 1);

    // Las sesiones previas mueren al instante
    expect(await readSession(prisma, sessions[0]!.token)).toBeNull();
    expect(await readSession(prisma, sessions[1]!.token)).toBeNull();

    // Se puede entrar con la forma NFC de la nueva contraseña
    const logged = await loginUser(
      prisma,
      { email: user.email, password: nfcPassword },
      { ip: "10.0.0.2", userAgent: "ua-new" },
    );
    expect(logged.user.id).toBe(user.id);

    // Reutilizar el mismo código falla con el mensaje genérico
    await expect(
      recoverWithCode(
        prisma,
        { email: user.email, recoveryCode: codes[3]!, newPassword: "otra clave de prueba dos" },
        { ip: "10.0.0.3" },
        NEVER_BREACHED,
      ),
    ).rejects.toThrowError(INVALID_RECOVERY);
  });

  it("consumo atómico bajo carrera concurrente: solo 1 de 2 peticiones con el mismo código triunfa", async () => {
    const { user, password } = await seedOwner();
    const { codes } = await regenerateRecoveryCodes(
      prisma,
      user.id,
      { currentPassword: password },
      { ip: "10.0.0.1" },
    );

    const results = await Promise.allSettled([
      recoverWithCode(
        prisma,
        { email: user.email, recoveryCode: codes[0]!, newPassword: "clave carrera uno prueba" },
        { ip: "10.0.0.10" },
        NEVER_BREACHED,
      ),
      recoverWithCode(
        prisma,
        { email: user.email, recoveryCode: codes[0]!, newPassword: "clave carrera dos prueba" },
        { ip: "10.0.0.11" },
        NEVER_BREACHED,
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(UnauthenticatedError);
    expect(((rejected[0] as PromiseRejectedResult).reason as Error).message).toBe(INVALID_RECOVERY);
  });

  it("si falla la nueva contraseña (corta o filtrada) no consume el código y no hace de oráculo", async () => {
    const { user, password } = await seedOwner();
    const { codes } = await regenerateRecoveryCodes(
      prisma,
      user.id,
      { currentPassword: password },
      { ip: "10.0.0.1" },
    );

    // Contraseña filtrada con código real → ValidationError y el código sigue sin usar
    await expect(
      recoverWithCode(
        prisma,
        { email: user.email, recoveryCode: codes[0]!, newPassword: BREACHED_PASSWORD },
        { ip: "10.0.0.2" },
        { isBreached: async (pw) => pw === BREACHED_PASSWORD },
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    // Misma respuesta con correo inexistente (sin oráculo)
    await expect(
      recoverWithCode(
        prisma,
        {
          email: "noexiste@ejemplo.com",
          recoveryCode: "AAAAA-BBBBB-CCCCC-DDDDD",
          newPassword: BREACHED_PASSWORD,
        },
        { ip: "10.0.0.3" },
        { isBreached: async (pw) => pw === BREACHED_PASSWORD },
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(await countUnusedRecoveryCodes(prisma, user.id)).toBe(RECOVERY_CODE_COUNT);
  });

  it("anti-enumeración (D-028): correo inexistente, cuenta inactiva, borrada y código inventado devuelven el mismo error", async () => {
    const { user, password } = await seedOwner();
    const { codes } = await regenerateRecoveryCodes(
      prisma,
      user.id,
      { currentPassword: password },
      { ip: "10.0.0.1" },
    );

    // 1) Correo inexistente
    await expect(
      recoverWithCode(
        prisma,
        {
          email: "desconocido@ejemplo.com",
          recoveryCode: codes[0]!,
          newPassword: "clave-valida-segura-1",
        },
        { ip: "10.0.0.20" },
        NEVER_BREACHED,
      ),
    ).rejects.toThrowError(INVALID_RECOVERY);

    // 2) Código inventado
    await expect(
      recoverWithCode(
        prisma,
        {
          email: user.email,
          recoveryCode: "00000-00000-00000-00000",
          newPassword: "clave-valida-segura-1",
        },
        { ip: "10.0.0.21" },
        NEVER_BREACHED,
      ),
    ).rejects.toThrowError(INVALID_RECOVERY);

    // 3) Cuenta desactivada
    await prisma.user.update({ where: { id: user.id }, data: { status: "disabled" } });
    await expect(
      recoverWithCode(
        prisma,
        { email: user.email, recoveryCode: codes[0]!, newPassword: "clave-valida-segura-1" },
        { ip: "10.0.0.22" },
        NEVER_BREACHED,
      ),
    ).rejects.toThrowError(INVALID_RECOVERY);

    // 4) Cuenta borrada lógicamente
    await prisma.user.update({
      where: { id: user.id },
      data: { status: "active", deletedAt: new Date() },
    });
    await expect(
      recoverWithCode(
        prisma,
        { email: user.email, recoveryCode: codes[0]!, newPassword: "clave-valida-segura-1" },
        { ip: "10.0.0.23" },
        NEVER_BREACHED,
      ),
    ).rejects.toThrowError(INVALID_RECOVERY);
  });

  it("rate limit por identidad normalizada tras 5 intentos fallidos (D-023)", async () => {
    const { user } = await seedOwner();
    for (let i = 0; i < 5; i++) {
      await expect(
        recoverWithCode(
          prisma,
          {
            email: i % 2 === 0 ? user.email : " OWNER@EJEMPLO.COM ",
            recoveryCode: "00000-00000-00000-00000",
            newPassword: "clave-valida-segura-1",
          },
          { ip: `10.0.1.${i}` },
          NEVER_BREACHED,
        ),
      ).rejects.toBeInstanceOf(UnauthenticatedError);
    }
    await expect(
      recoverWithCode(
        prisma,
        {
          email: "owner@ejemplo.com",
          recoveryCode: "00000-00000-00000-00000",
          newPassword: "clave-valida-segura-1",
        },
        { ip: "10.0.1.99" },
        NEVER_BREACHED,
      ),
    ).rejects.toBeInstanceOf(RateLimitError);
  });

  it("CLI scripts/reset-password.ts: rechaza --password, lee por stdin, respeta PWNED_RANGE_URL, NFC, sesiones y AuditLog", async () => {
    const { user, sessions } = await seedOwner();

    // 1) Nunca acepta --password por argumento CLI
    const badFlag = await runResetCli(["--email", user.email, "--password", "secreto-en-ps"], "", {
      DATABASE_URL: db.url,
      PWNED_RANGE_URL: pwned.url,
    });
    expect(badFlag.code).toBe(1);
    expect(badFlag.stderr).toContain("--password");

    // 2) Rechaza contraseña filtrada contra el doble PWNED_RANGE_URL sin revocar sesiones
    const breachedRun = await runResetCli(["--email", user.email], `${BREACHED_PASSWORD}\n`, {
      DATABASE_URL: db.url,
      PWNED_RANGE_URL: pwned.url,
    });
    expect(breachedRun.code).toBe(1);
    expect(breachedRun.stderr).toContain("filtración");
    expect(await readSession(prisma, sessions[0]!.token)).not.toBeNull();

    // 3) Restablece con NFD por stdin, invalida sesiones, escribe AuditLog y no imprime contraseña ni hash
    const cliNewPasswordNfd = "man\u0303ana-cli-segura-999";
    const cliNewPasswordNfc = "ma\u00f1ana-cli-segura-999";
    const okRun = await runResetCli(["--email", user.email], `${cliNewPasswordNfd}\n`, {
      DATABASE_URL: db.url,
      PWNED_RANGE_URL: pwned.url,
    });
    expect(okRun.code).toBe(0);
    expect(okRun.stdout).toContain("Sesiones cerradas: 2");
    expect(okRun.stdout).not.toContain(cliNewPasswordNfd);
    expect(okRun.stdout).not.toContain(cliNewPasswordNfc);
    expect(okRun.stdout).not.toContain("$argon2id$");
    expect(okRun.stderr).toBe("");

    // Sesiones anteriores invalidadas
    expect(await readSession(prisma, sessions[0]!.token)).toBeNull();
    expect(await readSession(prisma, sessions[1]!.token)).toBeNull();

    // AuditLog registrado
    const audit = await prisma.auditLog.findFirst({
      where: { userId: user.id, action: "auth.password.reset_cli" },
    });
    expect(audit).not.toBeNull();
    expect(JSON.stringify(audit)).not.toContain(cliNewPasswordNfc);

    // Login con la forma NFC funciona
    const logged = await loginUser(
      prisma,
      { email: user.email, password: cliNewPasswordNfc },
      { ip: "127.0.0.1", userAgent: "ua-cli" },
    );
    expect(logged.user.id).toBe(user.id);
  });

  it("resetPasswordViaCli rechaza cuentas inexistentes o inactivas", async () => {
    await expect(
      resetPasswordViaCli(
        prisma,
        { email: "nadie@ejemplo.com", newPassword: "clave-cli-segura-123" },
        {},
        NEVER_BREACHED,
      ),
    ).rejects.toThrowError(/No existe una cuenta activa/);
  });
});
