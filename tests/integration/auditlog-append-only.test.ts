import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

/**
 * F1-16 (D-028): `AuditLog` solo inserción desde el rol de aplicación (`mylifeos_app`).
 * Verifica con PostgreSQL 18 real que INSERT y SELECT funcionan y que UPDATE, DELETE,
 * TRUNCATE y cualquier intento de auto-escalado de privilegios fallan con 42501.
 */
let db: TestDatabase;
let adminPrisma: PrismaClient;
let appPrisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  adminPrisma = new PrismaClient({ datasourceUrl: db.url });
  appPrisma = new PrismaClient({ datasourceUrl: db.appUrl });
}, 120_000);

afterAll(async () => {
  await appPrisma?.$disconnect();
  await adminPrisma?.$disconnect();
  await db?.stop();
});

function hasPermissionDenied(err: unknown): boolean {
  const text = String(err instanceof Error ? err.message : err);
  return /permission denied|42501/i.test(text);
}

describe("F1-16 · AuditLog solo inserción con rol de aplicación (D-028)", () => {
  it("el rol de la app es mylifeos_app sin privilegios de superusuario ni propietario", async () => {
    const [who] = await appPrisma.$queryRaw<
      Array<{
        current_user: string;
        rolsuper: boolean;
        rolcreatedb: boolean;
        rolcreaterole: boolean;
      }>
    >`
      SELECT current_user::text, rolsuper, rolcreatedb, rolcreaterole
      FROM pg_roles
      WHERE rolname = current_user
    `;
    expect(who).toEqual({
      current_user: "mylifeos_app",
      rolsuper: false,
      rolcreatedb: false,
      rolcreaterole: false,
    });
  });

  it("permite INSERT y SELECT en AuditLog desde la app, y bloquea UPDATE, DELETE y TRUNCATE (42501)", async () => {
    const created = await appPrisma.auditLog.create({
      data: {
        action: "test.audit.append_only",
        entityType: "AuditLog",
        metadata: { step: "insert-ok" },
      },
    });
    expect(created.id).toBeTruthy();

    const fetched = await appPrisma.auditLog.findUnique({ where: { id: created.id } });
    expect(fetched?.action).toBe("test.audit.append_only");

    // UPDATE vía Prisma y vía SQL directo deben fallar con permission denied (42501).
    let updateErr: unknown = null;
    try {
      await appPrisma.auditLog.update({
        where: { id: created.id },
        data: { action: "tampered" },
      });
    } catch (err) {
      updateErr = err;
    }
    expect(updateErr).not.toBeNull();
    expect(hasPermissionDenied(updateErr)).toBe(true);

    let rawUpdateErr: unknown = null;
    try {
      await appPrisma.$executeRaw`UPDATE "AuditLog" SET action = 'tampered' WHERE id = ${created.id}::uuid`;
    } catch (err) {
      rawUpdateErr = err;
    }
    expect(rawUpdateErr).not.toBeNull();
    expect(hasPermissionDenied(rawUpdateErr)).toBe(true);

    // DELETE vía Prisma y vía SQL directo deben fallar con permission denied (42501).
    let deleteErr: unknown = null;
    try {
      await appPrisma.auditLog.delete({ where: { id: created.id } });
    } catch (err) {
      deleteErr = err;
    }
    expect(deleteErr).not.toBeNull();
    expect(hasPermissionDenied(deleteErr)).toBe(true);

    let rawDeleteErr: unknown = null;
    try {
      await appPrisma.$executeRaw`DELETE FROM "AuditLog" WHERE id = ${created.id}::uuid`;
    } catch (err) {
      rawDeleteErr = err;
    }
    expect(rawDeleteErr).not.toBeNull();
    expect(hasPermissionDenied(rawDeleteErr)).toBe(true);

    // TRUNCATE y auto-GRANT también deben fallar con 42501.
    let truncateErr: unknown = null;
    try {
      await appPrisma.$executeRawUnsafe('TRUNCATE "AuditLog"');
    } catch (err) {
      truncateErr = err;
    }
    expect(truncateErr).not.toBeNull();
    expect(hasPermissionDenied(truncateErr)).toBe(true);

    // En PostgreSQL, GRANT sin privilegio emite WARNING y no otorga nada: comprobar que sigue en false.
    await appPrisma.$executeRawUnsafe('GRANT UPDATE ON "AuditLog" TO mylifeos_app');
    const [privs] = await appPrisma.$queryRaw<
      Array<{
        can_select: boolean;
        can_insert: boolean;
        can_update: boolean;
        can_delete: boolean;
        can_truncate: boolean;
      }>
    >`
      SELECT
        has_table_privilege(current_user, 'public."AuditLog"', 'SELECT') AS can_select,
        has_table_privilege(current_user, 'public."AuditLog"', 'INSERT') AS can_insert,
        has_table_privilege(current_user, 'public."AuditLog"', 'UPDATE') AS can_update,
        has_table_privilege(current_user, 'public."AuditLog"', 'DELETE') AS can_delete,
        has_table_privilege(current_user, 'public."AuditLog"', 'TRUNCATE') AS can_truncate
    `;
    expect(privs).toEqual({
      can_select: true,
      can_insert: true,
      can_update: false,
      can_delete: false,
      can_truncate: false,
    });

    // La fila sigue intacta tras todos los intentos.
    const stillThere = await adminPrisma.auditLog.findUnique({ where: { id: created.id } });
    expect(stillThere?.action).toBe("test.audit.append_only");
  });

  it("el rol de la app conserva CRUD normal en el resto de tablas y ON DELETE SET NULL sigue funcionando", async () => {
    const user = await appPrisma.user.create({
      data: {
        email: "app-role-crud@example.test",
        passwordHash: "x",
        displayName: "App Role",
        passwordNormalization: "nfc",
      },
    });
    const audit = await appPrisma.auditLog.create({
      data: {
        userId: user.id,
        action: "test.user.created",
      },
    });

    await appPrisma.user.update({
      where: { id: user.id },
      data: { displayName: "App Role Updated" },
    });

    // Borrar el usuario dispara ON DELETE SET NULL en AuditLog.userId usando permisos del propietario,
    // sin que mylifeos_app necesite UPDATE sobre AuditLog y conservando intacta la fila de auditoría.
    await appPrisma.user.delete({ where: { id: user.id } });

    const persistedAudit = await appPrisma.auditLog.findUnique({ where: { id: audit.id } });
    expect(persistedAudit).not.toBeNull();
    expect(persistedAudit?.userId).toBeNull();
    expect(persistedAudit?.action).toBe("test.user.created");

    // La tabla interna _prisma_migrations no es accesible desde el rol de la app.
    let migErr: unknown = null;
    try {
      await appPrisma.$queryRawUnsafe('SELECT count(*) FROM "_prisma_migrations"');
    } catch (err) {
      migErr = err;
    }
    expect(migErr).not.toBeNull();
    expect(hasPermissionDenied(migErr)).toBe(true);
  });
});
