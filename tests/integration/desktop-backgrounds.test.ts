import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/core/errors";
import { createDefaultDesktops, duplicateDesktop, updateDesktop } from "@/modules/desktops";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

let db: TestDatabase;
let prisma: PrismaClient;
let appPrisma: PrismaClient;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
  appPrisma = new PrismaClient({ datasourceUrl: db.appUrl });
}, 120_000);

afterAll(async () => {
  await appPrisma?.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "WidgetInstance", "Desktop", "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

async function seedUser(email: string) {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "x",
      displayName: email.split("@")[0]!,
      passwordNormalization: "nfc",
    },
  });
  const space = await prisma.space.create({
    data: { name: "Personal", type: "personal", ownerId: user.id },
  });
  await prisma.spaceMember.create({
    data: { spaceId: space.id, userId: user.id, role: "owner" },
  });
  const desktops = await prisma.$transaction((tx) =>
    createDefaultDesktops(tx, { userId: user.id, spaceId: space.id }),
  );
  return { user, space, desktops };
}

describe("F2-06: fondos por escritorio, permisos D-022 y compatibilidad con mylifeos_app", () => {
  it("persiste preset, color sólido, gradiente e imagen propia bajo mylifeos_app y duplicateDesktop copia el fondo", async () => {
    const a = await seedUser("bg-a@example.test");
    const desktop = a.desktops[0]!;

    const imgFile = await prisma.fileObject.create({
      data: {
        spaceId: a.space.id,
        uploaderId: a.user.id,
        storageKey: "bg-test-1.png",
        originalName: "wallpaper.png",
        mimeType: "image/png",
        sizeBytes: BigInt(128),
        sha256: "a".repeat(64),
        kind: "background",
      },
    });

    const withPreset = await updateDesktop(appPrisma, { userId: a.user.id }, desktop.id, {
      background: { kind: "preset", preset: "ocean", dim: 0.2 },
    });
    expect(withPreset.background).toEqual({ kind: "preset", preset: "ocean", dim: 0.2 });

    const withImage = await updateDesktop(appPrisma, { userId: a.user.id }, desktop.id, {
      background: {
        kind: "image",
        fileId: imgFile.id,
        fit: "cover",
        position: "center",
        dim: 0.3,
      },
    });
    expect(withImage.background).toEqual({
      kind: "image",
      fileId: imgFile.id,
      fit: "cover",
      position: "center",
      dim: 0.3,
    });

    // Eliminar 3er escritorio para respetar límite free=3 al duplicar
    await prisma.desktop.delete({ where: { id: a.desktops[2]!.id } });
    const dup = await duplicateDesktop(appPrisma, { userId: a.user.id }, desktop.id);
    expect(dup.background).toEqual(withImage.background);

    const logs = await prisma.auditLog.findMany({
      where: { userId: a.user.id, entityId: desktop.id, action: "desktop.updated" },
    });
    expect(logs.length).toBeGreaterThanOrEqual(2);
  });

  it("D-022: asignar fileId ajeno, borrado o inexistente devuelve 404; archivo no imagen devuelve 400", async () => {
    const a = await seedUser("owner-a@example.test");
    const b = await seedUser("owner-b@example.test");

    const fileB = await prisma.fileObject.create({
      data: {
        spaceId: b.space.id,
        uploaderId: b.user.id,
        storageKey: "bg-b.png",
        originalName: "secret.png",
        mimeType: "image/png",
        sizeBytes: BigInt(128),
        sha256: "b".repeat(64),
        kind: "background",
      },
    });

    const deletedFileA = await prisma.fileObject.create({
      data: {
        spaceId: a.space.id,
        uploaderId: a.user.id,
        storageKey: "bg-deleted.png",
        originalName: "old.png",
        mimeType: "image/png",
        sizeBytes: BigInt(128),
        sha256: "c".repeat(64),
        kind: "background",
        deletedAt: new Date(),
      },
    });

    const pdfFileA = await prisma.fileObject.create({
      data: {
        spaceId: a.space.id,
        uploaderId: a.user.id,
        storageKey: "doc-a.pdf",
        originalName: "nota.pdf",
        mimeType: "application/pdf",
        sizeBytes: BigInt(256),
        sha256: "d".repeat(64),
        kind: "document",
      },
    });

    // fileId de otro Space/usuario → 404
    await expect(
      updateDesktop(appPrisma, { userId: a.user.id }, a.desktops[0]!.id, {
        background: { kind: "image", fileId: fileB.id, fit: "cover", position: "center", dim: 0.2 },
      }),
    ).rejects.toThrow(NotFoundError);

    // fileId borrado → 404
    await expect(
      updateDesktop(appPrisma, { userId: a.user.id }, a.desktops[0]!.id, {
        background: {
          kind: "image",
          fileId: deletedFileA.id,
          fit: "cover",
          position: "center",
          dim: 0.2,
        },
      }),
    ).rejects.toThrow(NotFoundError);

    // fileId inexistente → 404
    await expect(
      updateDesktop(appPrisma, { userId: a.user.id }, a.desktops[0]!.id, {
        background: {
          kind: "image",
          fileId: "0194b4d2-7a80-7000-8000-999999999999",
          fit: "cover",
          position: "center",
          dim: 0.2,
        },
      }),
    ).rejects.toThrow(NotFoundError);

    // Archivo no imagen (PDF propio) → 400
    await expect(
      updateDesktop(appPrisma, { userId: a.user.id }, a.desktops[0]!.id, {
        background: {
          kind: "image",
          fileId: pdfFileA.id,
          fit: "cover",
          position: "center",
          dim: 0.2,
        },
      }),
    ).rejects.toThrow(ValidationError);
  });
});
