import { rm } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { hashPassword } from "../../src/server/auth/password";
import { FILE_UPLOAD_BODY_LIMIT } from "../../src/server/http/body-limits";
import { newPrisma } from "../helpers/e2e-shell-seed";

const APP = `http://127.0.0.1:${process.env.E2E_APP_PORT || 3100}`;
const PASS = "clave archivos prueba segura e2e";

const createdUserIds: string[] = [];
const createdSpaceIds: string[] = [];
let userA: { userId: string; spaceId: string; email: string } | null = null;
let userB: { userId: string; spaceId: string; email: string } | null = null;

test.beforeAll(async () => {
  const prisma = newPrisma();
  try {
    const ts = Date.now();
    const hash = await hashPassword(PASS);
    for (const key of ["a", "b"] as const) {
      const email = `files-e2e-${key}-${ts}@ejemplo.com`;
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: hash,
          passwordNormalization: "nfc",
          displayName: `Files ${key.toUpperCase()}`,
          instanceRole: key === "a" ? "user" : "admin",
        },
      });
      const space = await prisma.space.create({
        data: {
          name: `Espacio ${key.toUpperCase()}`,
          type: "personal",
          ownerId: user.id,
          members: { create: { userId: user.id, role: "owner" } },
        },
      });
      createdUserIds.push(user.id);
      createdSpaceIds.push(space.id);
      if (key === "a") userA = { userId: user.id, spaceId: space.id, email };
      else userB = { userId: user.id, spaceId: space.id, email };
    }
  } finally {
    await prisma.$disconnect();
  }
});

test.afterAll(async () => {
  const prisma = newPrisma();
  try {
    const dataDir = process.env.DATA_DIR || "./data";
    for (const spaceId of createdSpaceIds) {
      await rm(path.resolve(dataDir, "uploads", spaceId), { recursive: true, force: true });
    }
    if (createdUserIds.length > 0) {
      await prisma.fileObject.deleteMany({ where: { spaceId: { in: createdSpaceIds } } });
      await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.space.deleteMany({ where: { ownerId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.rateLimit.deleteMany({});
  } finally {
    await prisma.$disconnect();
  }
});

test("F1-13 subida >1 MB, descarga autorizada (nosniff + attachment), aislamiento D-022 (404), bloqueo SVG y D-036/413", async ({
  browser,
}) => {
  expect(userA).not.toBeNull();
  expect(userB).not.toBeNull();
  const a = userA!;
  const b = userB!;

  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  try {
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    for (const [p, acc] of [
      [pageA, a],
      [pageB, b],
    ] as const) {
      await p.goto("/login");
      await p.getByLabel("Correo").fill(acc.email);
      await p.getByLabel("Contraseña").fill(PASS);
      await p.getByRole("button", { name: "Entrar" }).click();
      await p.waitForURL("**/inicio");
    }

    // 1) Subir PNG > 1 MB (prueba real de ROUTE_BODY_POLICIES + middlewareClientMaxBodySize)
    const width = 1000;
    const height = 500;
    const raw = Buffer.alloc(width * height * 3);
    for (let i = 0; i < raw.length; i++) {
      // Ruido determinista para que el PNG supere 1 MB tras compresión.
      // eslint-disable-next-line security/detect-object-injection
      raw[i] = (i * 1103515245 + 12345) & 0xff;
    }
    const largePng = await sharp(raw, { raw: { width, height, channels: 3 } })
      .png({ compressionLevel: 0 })
      .toBuffer();
    expect(largePng.length).toBeGreaterThan(1024 * 1024);

    const uploadRes = await pageA.request.post(`${APP}/api/v1/files`, {
      headers: { origin: APP, "x-requested-with": "myos" },
      multipart: {
        spaceId: a.spaceId,
        kind: "image",
        file: { name: "grande.png", mimeType: "image/png", buffer: largePng },
      },
    });
    expect(uploadRes.status()).toBe(201);
    expect(uploadRes.headers()["cache-control"]).toContain("no-store");
    const uploaded = (await uploadRes.json()) as {
      file: { id: string; mimeType: string; sizeBytes: number };
    };
    expect(uploaded.file.mimeType).toBe("image/png");

    // 2) Descarga por propietario → 200 con attachment, nosniff y private, no-store
    const dlRes = await pageA.request.get(`${APP}/api/v1/files/${uploaded.file.id}`);
    expect(dlRes.status()).toBe(200);
    expect(dlRes.headers()["content-type"]).toBe("image/png");
    expect(dlRes.headers()["content-disposition"]).toContain('attachment; filename="grande.png"');
    expect(dlRes.headers()["x-content-type-options"]).toBe("nosniff");
    expect(dlRes.headers()["cache-control"]).toContain("no-store");
    expect((await dlRes.body()).length).toBe(uploaded.file.sizeBytes);

    // 3) Otro usuario (incluso admin) → 404 (D-022)
    const crossRes = await pageB.request.get(`${APP}/api/v1/files/${uploaded.file.id}`);
    expect(crossRes.status()).toBe(404);

    // 4) SVG disfrazado de PNG → 400
    const svgRes = await pageA.request.post(`${APP}/api/v1/files`, {
      headers: { origin: APP, "x-requested-with": "myos" },
      multipart: {
        spaceId: a.spaceId,
        kind: "image",
        file: {
          name: "falso.png",
          mimeType: "image/png",
          buffer: Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
          ),
        },
      },
    });
    expect(svgRes.status()).toBe(400);

    // 5) Sin X-Requested-With → 403 (D-036)
    const noCsrf = await pageA.request.post(`${APP}/api/v1/files`, {
      headers: { origin: APP },
      multipart: {
        spaceId: a.spaceId,
        kind: "attachment",
        file: { name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("hola") },
      },
    });
    expect(noCsrf.status()).toBe(403);

    // 6) Exceso de FILE_UPLOAD_BODY_LIMIT → 413
    const overRes = await pageA.request.fetch(`${APP}/api/v1/files`, {
      method: "POST",
      headers: {
        origin: APP,
        "x-requested-with": "myos",
        "content-type": "multipart/form-data; boundary=x",
        "content-length": String(FILE_UPLOAD_BODY_LIMIT + 100),
      },
    });
    expect(overRes.status()).toBe(413);
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});
