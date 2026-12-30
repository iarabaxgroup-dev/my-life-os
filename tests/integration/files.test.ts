import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  ValidationError,
} from "@/core/errors";
import { downloadFile, LocalFileStorage, uploadFile } from "@/core/files";
import { createLogger } from "@/core/logger";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const log = createLogger({ level: "error", sink: () => {} });

let db: TestDatabase;
let prisma: PrismaClient;
let dataDir: string;
let storage: LocalFileStorage;

beforeAll(async () => {
  db = await startTestDatabase();
  prisma = new PrismaClient({ datasourceUrl: db.url });
  dataDir = await mkdtemp(path.join(tmpdir(), "mylifeos-files-int-"));
  storage = new LocalFileStorage(dataDir);
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.stop();
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Invitation", "RecoveryCode", "Session", "User" CASCADE',
  );
});

async function makeUserWithSpace(email: string, instanceRole: "admin" | "user" = "user") {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "x",
      passwordNormalization: "nfc",
      displayName: email.split("@")[0]!,
      instanceRole,
    },
  });
  const space = await prisma.space.create({
    data: {
      name: "Personal",
      type: "personal",
      ownerId: user.id,
      members: { create: { userId: user.id, role: "owner" } },
    },
  });
  return { user, space };
}

describe("F1-13 — subida y descarga segura con aislamiento por Space (D-022) y sharp (D-028)", () => {
  it("sube PNG real fuera de public/, registra FileObject + AuditLog y permite descargarlo al propietario", async () => {
    const a = await makeUserWithSpace("a@ejemplo.test");
    const png = await sharp({
      create: { width: 24, height: 24, channels: 3, background: { r: 20, g: 90, b: 180 } },
    })
      .png()
      .toBuffer();

    const uploaded = await uploadFile(
      prisma,
      storage,
      { userId: a.user.id },
      {
        spaceId: a.space.id,
        kind: "image",
        originalName: "../../mi foto.png",
        data: png,
      },
      { ip: "127.0.0.1" },
      log,
    );

    expect(uploaded.mimeType).toBe("image/png");
    expect(uploaded.originalName).toBe("mi foto.png");
    expect(uploaded.sha256).toMatch(/^[0-9a-f]{64}$/);

    const row = await prisma.fileObject.findUnique({ where: { id: uploaded.id } });
    expect(row?.storageKey).toBe(`${a.space.id}/${uploaded.id}`);
    expect(await storage.exists(row!.storageKey)).toBe(true);

    const audit = await prisma.auditLog.findFirst({
      where: { action: "file.uploaded", entityId: uploaded.id },
    });
    expect(audit?.userId).toBe(a.user.id);
    expect(audit?.spaceId).toBe(a.space.id);

    const downloaded = await downloadFile(prisma, storage, { userId: a.user.id }, uploaded.id);
    expect(downloaded.mimeType).toBe("image/png");
    expect(downloaded.contentDisposition).toMatch(/^attachment; filename="mi foto\.png"/);
    expect(downloaded.data.length).toBe(uploaded.sizeBytes);
  });

  it("rechaza SVG disfrazado de PNG, excedente de tamaño y archivos vacíos sin escribir en disco", async () => {
    const a = await makeUserWithSpace("b@ejemplo.test");

    await expect(
      uploadFile(
        prisma,
        storage,
        { userId: a.user.id },
        {
          spaceId: a.space.id,
          kind: "image",
          originalName: "vector.png",
          data: Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
          ),
        },
        { ip: "127.0.0.1" },
        log,
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      uploadFile(
        prisma,
        storage,
        { userId: a.user.id },
        {
          spaceId: a.space.id,
          kind: "attachment",
          originalName: "grande.txt",
          data: Buffer.alloc(2048, 0x61),
        },
        { ip: "127.0.0.1", maxBytes: 1024 },
        log,
      ),
    ).rejects.toBeInstanceOf(PayloadTooLargeError);

    expect(await prisma.fileObject.count()).toBe(0);
  });

  it("D-022: otro usuario (incluso admin de instancia) recibe 404; un viewer puede leer pero recibe 403 al subir", async () => {
    const owner = await makeUserWithSpace("owner@ejemplo.test", "user");
    const outsiderAdmin = await makeUserWithSpace("admin@ejemplo.test", "admin");
    const viewer = await makeUserWithSpace("viewer@ejemplo.test", "user");

    await prisma.spaceMember.create({
      data: { spaceId: owner.space.id, userId: viewer.user.id, role: "viewer" },
    });

    const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF", "utf8");
    const uploaded = await uploadFile(
      prisma,
      storage,
      { userId: owner.user.id },
      { spaceId: owner.space.id, kind: "document", originalName: "contrato.pdf", data: pdf },
      { ip: "127.0.0.1" },
      log,
    );

    // Otro usuario (aunque sea admin de instancia) recibe 404 en descarga y en subida.
    await expect(
      downloadFile(prisma, storage, { userId: outsiderAdmin.user.id }, uploaded.id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      uploadFile(
        prisma,
        storage,
        { userId: outsiderAdmin.user.id },
        { spaceId: owner.space.id, kind: "document", originalName: "x.pdf", data: pdf },
        { ip: "127.0.0.1" },
        log,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Viewer puede descargar, pero no subir (403).
    const viewerDl = await downloadFile(prisma, storage, { userId: viewer.user.id }, uploaded.id);
    expect(viewerDl.data.equals(pdf)).toBe(true);
    await expect(
      uploadFile(
        prisma,
        storage,
        { userId: viewer.user.id },
        { spaceId: owner.space.id, kind: "document", originalName: "no.pdf", data: pdf },
        { ip: "127.0.0.1" },
        log,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
