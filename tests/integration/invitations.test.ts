import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/core/errors";
import { createLogger } from "@/core/logger";
import {
  createInvitation,
  hashInvitationToken,
  listInvitations,
  revokeInvitation,
} from "@/server/auth/invitations";
import {
  REGISTRATION_CLOSED,
  registerFirstUser,
  registerWithInvitation,
} from "@/server/auth/register";
import { readSession } from "@/server/auth/session";
import { SetupTokenStore } from "@/server/auth/setup-token";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const log = createLogger({ level: "error", sink: () => {} });
const neverBreached = async () => false;
const alwaysBreached = async () => true;

const PASS_ADMIN = "clave larga de admin pruebas";
const PASS_INVITED = "clave larga de invitado pruebas";

let db: TestDatabase;
let prisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Invitation", "RecoveryCode", "Session", "User" CASCADE',
  );
});

async function seedAdmin(email = "admin@ejemplo.test") {
  const setup = new SetupTokenStore(() => {});
  setup.ensure();
  const setupToken = setup.peek()!;
  return registerFirstUser(
    prisma,
    { email, password: PASS_ADMIN, displayName: "Admin", setupToken },
    log,
    setup,
    { isBreached: neverBreached, clientIp: "127.0.0.1" },
  );
}

describe("F1-09 — invitaciones, roles, consumo atómico y anti-enumeración", () => {
  it("admin crea y lista invitaciones sin tokenHash, guarda SHA-256 y audita sin fugar el token", async () => {
    const admin = await seedAdmin();

    const created = await createInvitation(
      prisma,
      admin.id,
      { email: "  Nueva@Ejemplo.TEST " },
      { ip: "127.0.0.1" },
      log,
    );

    expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(created.invitation.email).toBe("nueva@ejemplo.test");
    expect(created.invitation.role).toBe("user");
    expect(created.invitation.status).toBe("pending");

    const row = await prisma.invitation.findUnique({ where: { id: created.invitation.id } });
    expect(row?.tokenHash).toBe(hashInvitationToken(created.token));
    expect(row?.tokenHash).not.toBe(created.token);

    const listed = await listInvitations(prisma);
    expect(listed).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toContain(created.token);
    expect(JSON.stringify(listed)).not.toContain(row!.tokenHash);

    const audit = await prisma.auditLog.findFirst({
      where: { action: "auth.invitation.created", entityId: created.invitation.id },
    });
    expect(audit).not.toBeNull();
    expect(JSON.stringify(audit)).not.toContain(created.token);
    expect(JSON.stringify(audit)).not.toContain(row!.tokenHash);
  });

  it("rechaza con 409 invitar un correo ya registrado o con invitación pendiente vigente", async () => {
    const admin = await seedAdmin();

    await expect(
      createInvitation(prisma, admin.id, { email: "admin@ejemplo.test" }, { ip: "127.0.0.1" }, log),
    ).rejects.toBeInstanceOf(ConflictError);

    const first = await createInvitation(
      prisma,
      admin.id,
      { email: "doble@ejemplo.test" },
      { ip: "127.0.0.1" },
      log,
    );
    await expect(
      createInvitation(prisma, admin.id, { email: "DOBLE@ejemplo.test" }, { ip: "127.0.0.1" }, log),
    ).rejects.toBeInstanceOf(ConflictError);

    // Tras revocar, sí permite invitar de nuevo al mismo correo.
    await revokeInvitation(prisma, admin.id, first.invitation.id, { ip: "127.0.0.1" }, log);
    const second = await createInvitation(
      prisma,
      admin.id,
      { email: "doble@ejemplo.test", role: "admin" },
      { ip: "127.0.0.1" },
      log,
    );
    expect(second.invitation.role).toBe("admin");
  });

  it("acepta invitación atómicamente (User + Space + SpaceMember + UserPreference + Session + AuditLog) y bloquea roles user en admin API", async () => {
    const admin = await seedAdmin();
    const { token, invitation } = await createInvitation(
      prisma,
      admin.id,
      { email: "invitado@ejemplo.test", role: "user" },
      { ip: "127.0.0.1" },
      log,
    );

    const accepted = await registerWithInvitation(
      prisma,
      {
        email: "  INVITADO@ejemplo.test ",
        password: PASS_INVITED,
        displayName: "Invitado Uno",
        invitationToken: token,
      },
      log,
      { isBreached: neverBreached, clientIp: "127.0.0.1", userAgent: "Vitest" },
    );

    expect(accepted.user.email).toBe("invitado@ejemplo.test");
    expect(accepted.user.instanceRole).toBe("user");

    const active = await readSession(prisma, accepted.session.token);
    expect(active?.userId).toBe(accepted.user.id);
    expect(active?.instanceRole).toBe("user");

    const userRow = await prisma.user.findUnique({ where: { id: accepted.user.id } });
    expect(userRow?.passwordNormalization).toBe("nfc");
    expect(userRow?.instanceRole).toBe("user");

    const invRow = await prisma.invitation.findUnique({ where: { id: invitation.id } });
    expect(invRow?.acceptedAt).not.toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: { action: "auth.invitation.accepted", entityId: invitation.id },
    });
    expect(audit?.userId).toBe(accepted.user.id);
    expect(JSON.stringify(audit)).not.toContain(token);

    // Usuario con rol `user` recibe 403 al intentar crear o revocar invitaciones.
    await expect(
      createInvitation(
        prisma,
        accepted.user.id,
        { email: "otro@ejemplo.test" },
        { ip: "127.0.0.1" },
        log,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const pending = await createInvitation(
      prisma,
      admin.id,
      { email: "pendiente@ejemplo.test" },
      { ip: "127.0.0.1" },
      log,
    );
    await expect(
      revokeInvitation(prisma, accepted.user.id, pending.invitation.id, { ip: "127.0.0.1" }, log),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Revocar invitación ya aceptada o id inválido devuelve 404 genérico.
    await expect(
      revokeInvitation(prisma, admin.id, invitation.id, { ip: "127.0.0.1" }, log),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      revokeInvitation(prisma, admin.id, "no-es-uuid", { ip: "127.0.0.1" }, log),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("no consume acceptedAt si falla la contraseña (NFC o filtración D-033), y permite reintentar con contraseña válida", async () => {
    const admin = await seedAdmin();
    const { token, invitation } = await createInvitation(
      prisma,
      admin.id,
      { email: "reintento@ejemplo.test" },
      { ip: "127.0.0.1" },
      log,
    );

    // Contraseña demasiado corta → ValidationError sin quemar el token
    await expect(
      registerWithInvitation(
        prisma,
        {
          email: "reintento@ejemplo.test",
          password: "corta",
          displayName: "Reintento",
          invitationToken: token,
        },
        log,
        { isBreached: neverBreached },
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    // Contraseña filtrada (D-033) → ValidationError sin quemar el token
    await expect(
      registerWithInvitation(
        prisma,
        {
          email: "reintento@ejemplo.test",
          password: PASS_INVITED,
          displayName: "Reintento",
          invitationToken: token,
        },
        log,
        { isBreached: alwaysBreached },
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    const stillPending = await prisma.invitation.findUnique({ where: { id: invitation.id } });
    expect(stillPending?.acceptedAt).toBeNull();

    // Con contraseña válida el mismo token sigue funcionando
    const ok = await registerWithInvitation(
      prisma,
      {
        email: "reintento@ejemplo.test",
        password: PASS_INVITED,
        displayName: "Reintento",
        invitationToken: token,
      },
      log,
      { isBreached: neverBreached },
    );
    expect(ok.user.email).toBe("reintento@ejemplo.test");
  });

  it("rechaza con 403 genérico indistinguible token inexistente, caducado, revocado, usado o correo distinto", async () => {
    const admin = await seedAdmin();
    const baseNow = new Date("2026-12-30T12:00:00.000Z");

    const expired = await createInvitation(
      prisma,
      admin.id,
      { email: "caducada@ejemplo.test", expiresInDays: 1 },
      { ip: "127.0.0.1", now: baseNow },
      log,
    );
    const revoked = await createInvitation(
      prisma,
      admin.id,
      { email: "revocada@ejemplo.test" },
      { ip: "127.0.0.1", now: baseNow },
      log,
    );
    await revokeInvitation(prisma, admin.id, revoked.invitation.id, { ip: "127.0.0.1" }, log);

    const used = await createInvitation(
      prisma,
      admin.id,
      { email: "usada@ejemplo.test" },
      { ip: "127.0.0.1", now: baseNow },
      log,
    );
    await registerWithInvitation(
      prisma,
      {
        email: "usada@ejemplo.test",
        password: PASS_INVITED,
        displayName: "Usada",
        invitationToken: used.token,
      },
      log,
      { isBreached: neverBreached, now: baseNow },
    );

    const wrongEmail = await createInvitation(
      prisma,
      admin.id,
      { email: "destinatario@ejemplo.test" },
      { ip: "127.0.0.1", now: baseNow },
      log,
    );

    const cases = [
      { email: "nadie@ejemplo.test", token: "a".repeat(43), now: baseNow },
      {
        email: "caducada@ejemplo.test",
        token: expired.token,
        now: new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000),
      },
      { email: "revocada@ejemplo.test", token: revoked.token, now: baseNow },
      { email: "usada@ejemplo.test", token: used.token, now: baseNow },
      { email: "ajeno@ejemplo.test", token: wrongEmail.token, now: baseNow },
    ];

    for (const c of cases) {
      const err = await registerWithInvitation(
        prisma,
        {
          email: c.email,
          password: PASS_INVITED,
          displayName: "Prueba",
          invitationToken: c.token,
        },
        log,
        { isBreached: neverBreached, now: c.now },
      ).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ForbiddenError);
      expect((err as ForbiddenError).message).toBe(REGISTRATION_CLOSED);
    }

    // El registro abierto sin invitación sigue cerrado (403)
    const setup = new SetupTokenStore(() => {});
    setup.ensure();
    const setupToken = setup.peek()!;
    await expect(
      registerFirstUser(
        prisma,
        {
          email: "abierto@ejemplo.test",
          password: PASS_INVITED,
          displayName: "Abierto",
          setupToken,
        },
        log,
        setup,
        { isBreached: neverBreached },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("carrera concurrente aceptando el mismo token: exactamente 1 éxito y sin huérfanos", async () => {
    const admin = await seedAdmin();
    const { token } = await createInvitation(
      prisma,
      admin.id,
      { email: "carrera@ejemplo.test" },
      { ip: "127.0.0.1" },
      log,
    );

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) =>
        registerWithInvitation(
          prisma,
          {
            email: "carrera@ejemplo.test",
            password: PASS_INVITED,
            displayName: `Carrera ${i}`,
            invitationToken: token,
          },
          log,
          { isBreached: neverBreached, clientIp: "127.0.0.1" },
        ),
      ),
    );

    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(7);
    for (const f of failed) {
      expect((f as PromiseRejectedResult).reason).toBeInstanceOf(ForbiddenError);
      expect(((f as PromiseRejectedResult).reason as ForbiddenError).message).toBe(
        REGISTRATION_CLOSED,
      );
    }

    expect(await prisma.user.count({ where: { email: "carrera@ejemplo.test" } })).toBe(1);
    const createdUser = await prisma.user.findUnique({ where: { email: "carrera@ejemplo.test" } });
    expect(await prisma.space.count({ where: { ownerId: createdUser!.id } })).toBe(1);
    expect(await prisma.session.count({ where: { userId: createdUser!.id } })).toBe(1);
  });
});
