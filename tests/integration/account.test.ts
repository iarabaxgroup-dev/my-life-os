import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
} from "@/core/errors";
import {
  changePassword,
  getProfile,
  listActiveSessions,
  revokeSessionById,
  revokeSessions,
  updateProfile,
} from "@/server/auth/account";
import { loginUser } from "@/server/auth/login";
import { hashPassword } from "@/server/auth/password";
import { createSession, readSession } from "@/server/auth/session";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const NEVER_BREACHED = { isBreached: async () => false };

describe("F1-08 integración: perfil, cambio de contraseña y sesiones activas", () => {
  let db: TestDatabase;
  let prisma: PrismaClient;

  beforeAll(async () => {
    db = await startTestDatabase();
    prisma = new PrismaClient({ datasourceUrl: db.url });
  }, 60_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.stop();
  });

  beforeEach(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.rateLimit.deleteMany();
    await prisma.session.deleteMany();
    await prisma.spaceMember.deleteMany();
    await prisma.space.deleteMany();
    await prisma.userPreference.deleteMany();
    await prisma.user.deleteMany();
  });

  async function seedUser(opts: {
    email: string;
    password: string;
    displayName: string;
    normalization?: "raw" | "nfc";
  }) {
    const passwordHash = await hashPassword(opts.password);
    const user = await prisma.user.create({
      data: {
        email: opts.email,
        passwordHash,
        passwordNormalization: opts.normalization ?? "nfc",
        displayName: opts.displayName,
        instanceRole: "admin",
      },
    });
    const space = await prisma.space.create({
      data: {
        name: `Espacio de ${opts.displayName}`,
        type: "personal",
        ownerId: user.id,
        members: { create: { userId: user.id, role: "owner" } },
      },
    });
    return { user, space };
  }

  it("perfil: lee sin passwordHash, actualiza displayName con AuditLog y rechaza campos extra", async () => {
    const { user } = await seedUser({
      email: "perfil@ejemplo.com",
      password: "clave inicial de prueba",
      displayName: "Nombre Inicial",
    });

    const snap = await getProfile(prisma, user.id);
    expect(snap.user).toEqual({
      id: user.id,
      email: "perfil@ejemplo.com",
      displayName: "Nombre Inicial",
      instanceRole: "admin",
    });
    expect(snap.spaces).toHaveLength(1);
    expect(JSON.stringify(snap)).not.toContain("$argon2id$");

    const updated = await updateProfile(
      prisma,
      user.id,
      { displayName: "  Nombre Nuevo <script>  " },
      { ip: "10.0.0.1" },
    );
    expect(updated.displayName).toBe("Nombre Nuevo <script>");

    const audit = await prisma.auditLog.findFirst({
      where: { userId: user.id, action: "auth.profile.updated" },
    });
    expect(audit).not.toBeNull();

    await expect(
      updateProfile(
        prisma,
        user.id,
        { displayName: "Otro", email: "hack@ejemplo.com" },
        { ip: "10.0.0.1" },
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("cambio de contraseña: migra raw → nfc, revoca sesiones previas, rota la actual y registra AuditLog", async () => {
    // Cuenta legada con marca raw y contraseña NFD
    const rawNfdPassword = "cafe\u0301 clave legada raw";
    const { user } = await seedUser({
      email: "raw@ejemplo.com",
      password: rawNfdPassword,
      displayName: "Usuario Raw",
      normalization: "raw",
    });
    const sCurrent = await createSession(prisma, {
      userId: user.id,
      ip: "10.0.0.1",
      userAgent: "Browser A",
    });
    const sOther = await createSession(prisma, {
      userId: user.id,
      ip: "10.0.0.2",
      userAgent: "Browser B",
    });

    // Contraseña nueva en NFD → debe guardarse como NFC
    const newNfd = "man\u0303ana nueva clave segura";
    const newNfc = "ma\u00f1ana nueva clave segura";

    const res = await changePassword(
      prisma,
      user.id,
      sCurrent.sessionId,
      { currentPassword: rawNfdPassword, newPassword: newNfd },
      { ip: "10.0.0.1", userAgent: "Browser A" },
      NEVER_BREACHED,
    );
    expect(res.revokedCount).toBe(2);
    expect(res.sessionId).not.toBe(sCurrent.sessionId);
    expect(res.token).not.toBe(sCurrent.token);

    // Ambas sesiones previas (incluida la anterior de la misma pestaña) están muertas
    expect(await readSession(prisma, sCurrent.token)).toBeNull();
    expect(await readSession(prisma, sOther.token)).toBeNull();
    // La sesión rotada sí es válida
    const active = await readSession(prisma, res.token);
    expect(active?.sessionId).toBe(res.sessionId);

    // La marca pasó a nfc y el login con NFC funciona
    const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(dbUser.passwordNormalization).toBe("nfc");
    const logged = await loginUser(
      prisma,
      { email: user.email, password: newNfc },
      { ip: "10.0.0.3", userAgent: "Browser C" },
    );
    expect(logged.user.id).toBe(user.id);

    // AuditLog sin secretos
    const audit = await prisma.auditLog.findFirst({
      where: { userId: user.id, action: "auth.password.changed" },
    });
    expect(audit).not.toBeNull();
    expect(JSON.stringify(audit)).not.toContain(newNfc);
    expect(JSON.stringify(audit)).not.toContain(res.token);
  });

  it("cambio de contraseña fallido (clave actual errónea o nueva filtrada) no revoca ni rota sesiones y aplica rate limit", async () => {
    const { user } = await seedUser({
      email: "failpw@ejemplo.com",
      password: "clave inicial de prueba",
      displayName: "Fail PW",
    });
    const s1 = await createSession(prisma, { userId: user.id, ip: "10.0.0.1", userAgent: "ua-1" });
    const s2 = await createSession(prisma, { userId: user.id, ip: "10.0.0.2", userAgent: "ua-2" });

    // Contraseña filtrada → ValidationError, sesiones intactas
    await expect(
      changePassword(
        prisma,
        user.id,
        s1.sessionId,
        { currentPassword: "clave inicial de prueba", newPassword: "clave filtrada de prueba" },
        { ip: "10.0.0.1", userAgent: "ua-1" },
        { isBreached: async () => true },
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await readSession(prisma, s1.token)).not.toBeNull();
    expect(await readSession(prisma, s2.token)).not.toBeNull();

    // 4 fallos más de contraseña actual (5 intentos en total con el anterior) + 6º → 429
    for (let i = 0; i < 4; i++) {
      await expect(
        changePassword(
          prisma,
          user.id,
          s1.sessionId,
          { currentPassword: "clave actual equivocada", newPassword: "otra clave nueva valida" },
          { ip: `10.0.2.${i}`, userAgent: "ua-1" },
          NEVER_BREACHED,
        ),
      ).rejects.toBeInstanceOf(UnauthenticatedError);
    }
    await expect(
      changePassword(
        prisma,
        user.id,
        s1.sessionId,
        { currentPassword: "clave inicial de prueba", newPassword: "otra clave nueva valida" },
        { ip: "10.0.2.99", userAgent: "ua-1" },
        NEVER_BREACHED,
      ),
    ).rejects.toBeInstanceOf(RateLimitError);

    // Las sesiones siguen vivas
    expect(await readSession(prisma, s1.token)).not.toBeNull();
    expect(await readSession(prisma, s2.token)).not.toBeNull();
  });

  it("sesiones activas: aislamiento entre usuarios, sin tokenHash ni expiradas, anti-IDOR 404 y cierre individual/masivo", async () => {
    const a = await seedUser({
      email: "a@ejemplo.com",
      password: "clave inicial de prueba",
      displayName: "Usuario A",
    });
    const b = await seedUser({
      email: "b@ejemplo.com",
      password: "clave inicial de prueba",
      displayName: "Usuario B",
    });

    const a1 = await createSession(prisma, { userId: a.user.id, ip: "10.0.0.1", userAgent: "A-1" });
    const a2 = await createSession(prisma, { userId: a.user.id, ip: "10.0.0.2", userAgent: "A-2" });
    const a3 = await createSession(prisma, { userId: a.user.id, ip: "10.0.0.3", userAgent: "A-3" });
    const b1 = await createSession(prisma, { userId: b.user.id, ip: "10.0.0.9", userAgent: "B-1" });

    // Sesión caducada de A no debe listarse
    await prisma.session.create({
      data: {
        userId: a.user.id,
        tokenHash: "expired-hash-test-only",
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const listed = await listActiveSessions(prisma, a.user.id, a1.sessionId);
    expect(listed).toHaveLength(3);
    expect(listed.filter((s) => s.isCurrent)).toHaveLength(1);
    expect(listed.find((s) => s.id === a1.sessionId)?.isCurrent).toBe(true);
    expect(listed.some((s) => s.id === b1.sessionId)).toBe(false);
    expect(JSON.stringify(listed)).not.toContain("tokenHash");

    // Anti-IDOR: A intenta cerrar sesión de B o id inexistente o malformado → 404 idéntico
    await expect(
      revokeSessionById(prisma, a.user.id, b1.sessionId, a1.sessionId, { ip: "10.0.0.1" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      revokeSessionById(prisma, a.user.id, "0193b5a0-1234-7abc-8def-0123456789ab", a1.sessionId, {
        ip: "10.0.0.1",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      revokeSessionById(prisma, a.user.id, "no-es-uuid", a1.sessionId, { ip: "10.0.0.1" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    // La sesión de B sigue intacta
    expect(await readSession(prisma, b1.token)).not.toBeNull();

    // Cerrar una sesión concreta de A (a2)
    const one = await revokeSessionById(prisma, a.user.id, a2.sessionId, a1.sessionId, {
      ip: "10.0.0.1",
    });
    expect(one.revokedCurrent).toBe(false);
    expect(await readSession(prisma, a2.token)).toBeNull();
    expect(await readSession(prisma, a1.token)).not.toBeNull();
    expect(await readSession(prisma, a3.token)).not.toBeNull();

    // Cerrar las demás sesiones (`scope: "others"`)
    const others = await revokeSessions(
      prisma,
      a.user.id,
      a1.sessionId,
      { scope: "others" },
      { ip: "10.0.0.1" },
    );
    // Borra a3 y también la fila caducada de A.
    expect(others.revokedCount).toBe(2);
    expect(others.revokedCurrent).toBe(false);
    expect(await readSession(prisma, a3.token)).toBeNull();
    expect(await readSession(prisma, a1.token)).not.toBeNull();

    // Cerrar todas (`scope: "all"`)
    const all = await revokeSessions(
      prisma,
      a.user.id,
      a1.sessionId,
      { scope: "all" },
      { ip: "10.0.0.1" },
    );
    expect(all.revokedCount).toBe(1);
    expect(all.revokedCurrent).toBe(true);
    expect(await readSession(prisma, a1.token)).toBeNull();
    // B sigue intacta
    expect(await readSession(prisma, b1.token)).not.toBeNull();
  });
});
