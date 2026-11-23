import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, toHttpError } from "@/core/errors";
import { requireSpaceAccess, withSpaceAccess, type SpaceRef } from "@/server/auth/access";
import {
  SESSION_COOKIE,
  createSession,
  hashSessionToken,
  newSessionToken,
} from "@/server/auth/session";
import { stampSocketHeaders } from "@/server/http/socket-stamp";
import { startTestDatabase, type TestDatabase } from "../helpers/embedded-pg";

const APP = "https://app.test";
const SOCKET = "203.0.113.44";

let db: TestDatabase;
let prisma: PrismaClient;
let gate: (req: Request) => Promise<Response>;
let logout: (req: Request) => Promise<Response>;
let login: (req: Request) => Promise<Response>;
let register: (req: Request) => Promise<Response>;

beforeAll(async () => {
  db = await startTestDatabase();
  vi.stubEnv("DATABASE_URL", db.url);
  vi.stubEnv("APP_URL", APP);
  vi.stubEnv("NODE_ENV", "test");
  delete (globalThis as { prisma?: unknown }).prisma;
  ({ GET: gate } = await import("@/app/acceso-interno/route"));
  ({ POST: logout } = await import("@/app/api/v1/auth/logout/route"));
  ({ POST: login } = await import("@/app/api/v1/auth/login/route"));
  ({ POST: register } = await import("@/app/api/v1/auth/register/route"));
  prisma = new PrismaClient({ datasourceUrl: db.url });
}, 120_000);

afterAll(async () => {
  const { prisma: appPrisma } = await import("@/server/db");
  await appPrisma.$disconnect();
  await prisma?.$disconnect();
  await db?.stop();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Notification", "FileObject", "RateLimit", "AuditLog", "UserPreference", "SpaceMember", "Space", "Session", "User" CASCADE',
  );
});

function httpError(run: () => Promise<unknown>) {
  return run().then(
    () => {
      throw new Error("debía fallar");
    },
    (err: unknown) => toHttpError(err),
  );
}

async function makeUser(email: string, displayName: string) {
  const user = await prisma.user.create({
    data: { email, passwordHash: "x", displayName, passwordNormalization: "nfc" },
  });
  const space = await prisma.space.create({
    data: { name: `Espacio ${displayName}`, type: "personal", ownerId: user.id },
  });
  await prisma.spaceMember.create({
    data: { spaceId: space.id, userId: user.id, role: "owner" },
  });
  return { user, space };
}

function request(path: string, body: unknown, extra: Record<string, string> = {}) {
  const headers = new Headers({
    "content-type": "application/json",
    origin: APP,
    host: new URL(APP).host,
    "x-requested-with": "myos",
    ...extra,
  });
  stampSocketHeaders(headers, SOCKET);
  return new Request(`${APP}${path}`, {
    method: "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function gateRequest(path: string, cookie?: string, method = "GET") {
  const headers = new Headers({ "x-mylifeos-path": path });
  if (cookie) headers.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return new Request("http://127.0.0.1:3000/acceso-interno", { method, headers });
}

describe("aislamiento entre Spaces (F1-05)", () => {
  it("B no lee ni escribe el Space de A; el rol sale de la base", async () => {
    const ada = await makeUser("ada@example.test", "Ada");
    const bea = await makeUser("bea@example.test", "Bea");
    const shared = await prisma.space.create({
      data: { name: "Compartido", type: "shared", ownerId: ada.user.id },
    });
    await prisma.spaceMember.create({
      data: { spaceId: shared.id, userId: ada.user.id, role: "owner" },
    });
    await prisma.spaceMember.create({
      data: { spaceId: shared.id, userId: bea.user.id, role: "editor" },
    });
    const before = await prisma.space.findUniqueOrThrow({ where: { id: ada.space.id } });

    let ran = false;
    const denied = await httpError(() =>
      withSpaceAccess(prisma, { userId: bea.user.id }, ada.space.id, "read", [], async () => {
        ran = true;
        return "no";
      }),
    );
    expect(ran).toBe(false);
    expect(denied).toEqual({
      status: 404,
      body: { error: { code: "NOT_FOUND", message: "No encontrado" } },
    });
    expect(JSON.stringify(denied.body)).not.toContain("Ada");
    expect(JSON.stringify(denied.body)).not.toContain("ada@example.test");
    const after = await prisma.space.findUniqueOrThrow({ where: { id: ada.space.id } });
    expect(after.name).toBe(before.name);
    expect(after.updatedAt.toISOString()).toBe(before.updatedAt.toISOString());

    const read = await withSpaceAccess(
      prisma,
      { userId: bea.user.id },
      shared.id,
      "read",
      [],
      async (tx, access) => {
        expect(access.role).toBe("editor");
        return tx.space.findUniqueOrThrow({
          where: { id: access.spaceId },
          select: { name: true },
        });
      },
    );
    expect(read.name).toBe("Compartido");

    await withSpaceAccess(
      prisma,
      { userId: bea.user.id },
      shared.id,
      "write",
      [],
      async (tx, access) => {
        await tx.space.update({ where: { id: access.spaceId }, data: { name: "Editado" } });
      },
    );
    expect((await prisma.space.findUniqueOrThrow({ where: { id: shared.id } })).name).toBe(
      "Editado",
    );

    await prisma.spaceMember.update({
      where: { spaceId_userId: { spaceId: shared.id, userId: bea.user.id } },
      data: { role: "viewer" },
    });
    ran = false;
    const forbidden = await httpError(() =>
      withSpaceAccess(prisma, { userId: bea.user.id }, shared.id, "write", [], async () => {
        ran = true;
        await prisma.space.update({ where: { id: shared.id }, data: { name: "No" } });
      }),
    );
    expect(ran).toBe(false);
    expect(forbidden.status).toBe(403);
    expect(JSON.stringify(forbidden.body)).not.toContain("Editado");
    expect(JSON.stringify(forbidden.body)).not.toContain("Compartido");
    expect((await prisma.space.findUniqueOrThrow({ where: { id: shared.id } })).name).toBe(
      "Editado",
    );

    const asViewer = await withSpaceAccess(
      prisma,
      { userId: bea.user.id },
      shared.id,
      "read",
      [],
      async (_tx, access) => access.role,
    );
    expect(asViewer).toBe("viewer");
  });

  it("el 404 es el mismo si falta el Space, la membresía, la cuenta o el id", async () => {
    const ada = await makeUser("ada@example.test", "Ada");
    const bea = await makeUser("bea@example.test", "Bea");
    await prisma.user.update({
      where: { id: bea.user.id },
      data: { instanceRole: "admin" },
    });
    const missingId = randomUUID();
    const missing = await httpError(() =>
      requireSpaceAccess(prisma, { userId: ada.user.id }, missingId, "read"),
    );
    const invalid = await httpError(() =>
      requireSpaceAccess(prisma, { userId: ada.user.id }, "no-es-uuid", "read"),
    );
    const foreign = await httpError(() =>
      requireSpaceAccess(prisma, { userId: bea.user.id }, ada.space.id, "write"),
    );
    const goneUser = await (async () => {
      await prisma.user.update({ where: { id: ada.user.id }, data: { deletedAt: new Date() } });
      return httpError(() =>
        requireSpaceAccess(prisma, { userId: ada.user.id }, ada.space.id, "read"),
      );
    })();
    await prisma.user.update({
      where: { id: ada.user.id },
      data: { deletedAt: null, status: "disabled" },
    });
    const disabled = await httpError(() =>
      requireSpaceAccess(prisma, { userId: ada.user.id }, ada.space.id, "read"),
    );
    await prisma.user.update({ where: { id: ada.user.id }, data: { status: "active" } });
    await prisma.space.update({ where: { id: ada.space.id }, data: { deletedAt: new Date() } });
    const deletedSpace = await httpError(() =>
      requireSpaceAccess(prisma, { userId: ada.user.id }, ada.space.id, "read"),
    );
    for (const body of [invalid, foreign, goneUser, disabled, deletedSpace]) {
      expect(body).toEqual(missing);
    }
    expect(JSON.stringify(foreign.body)).not.toContain("Espacio Ada");
    expect(JSON.stringify(foreign.body)).not.toContain(ada.space.id);
    const name = (await prisma.space.findUniqueOrThrow({ where: { id: ada.space.id } })).name;
    expect(name).toBe("Espacio Ada");
  });

  it("un id de otro Space, borrado o de clase desconocida no modifica la fila", async () => {
    const ada = await makeUser("ada@example.test", "Ada");
    const bea = await makeUser("bea@example.test", "Bea");
    const shared = await prisma.space.create({
      data: { name: "Compartido", type: "shared", ownerId: ada.user.id },
    });
    await prisma.spaceMember.create({
      data: { spaceId: shared.id, userId: ada.user.id, role: "owner" },
    });
    await prisma.spaceMember.create({
      data: { spaceId: shared.id, userId: bea.user.id, role: "editor" },
    });
    const file = await prisma.fileObject.create({
      data: {
        spaceId: ada.space.id,
        uploaderId: ada.user.id,
        storageKey: "ada-file",
        originalName: "privado-ada",
        mimeType: "text/plain",
        sizeBytes: 4n,
        sha256: "ab".repeat(32),
        kind: "document",
      },
    });
    const own = await prisma.fileObject.create({
      data: {
        spaceId: shared.id,
        uploaderId: ada.user.id,
        storageKey: "shared-file",
        originalName: "del-compartido",
        mimeType: "text/plain",
        sizeBytes: 4n,
        sha256: "cd".repeat(32),
        kind: "document",
      },
    });
    const note = await prisma.notification.create({
      data: {
        userId: ada.user.id,
        spaceId: ada.space.id,
        type: "test",
        title: "aviso-ada",
        dedupeKey: "ada-1",
      },
    });

    let ran = false;
    await expect(
      withSpaceAccess(
        prisma,
        { userId: bea.user.id },
        shared.id,
        "write",
        [{ kind: "file", id: file.id }],
        async () => {
          ran = true;
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(ran).toBe(false);
    expect(
      (await prisma.fileObject.findUniqueOrThrow({ where: { id: file.id } })).originalName,
    ).toBe("privado-ada");
    expect((await prisma.space.findUniqueOrThrow({ where: { id: shared.id } })).name).toBe(
      "Compartido",
    );

    await withSpaceAccess(
      prisma,
      { userId: bea.user.id },
      shared.id,
      "write",
      [{ kind: "file", id: own.id }],
      async (tx) => {
        await tx.fileObject.update({ where: { id: own.id }, data: { originalName: "tocado" } });
      },
    );
    expect(
      (await prisma.fileObject.findUniqueOrThrow({ where: { id: own.id } })).originalName,
    ).toBe("tocado");

    await prisma.fileObject.update({ where: { id: own.id }, data: { deletedAt: new Date() } });
    await expect(
      withSpaceAccess(
        prisma,
        { userId: bea.user.id },
        shared.id,
        "read",
        [{ kind: "file", id: own.id }],
        async () => {
          return "no";
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(
      (await prisma.fileObject.findUniqueOrThrow({ where: { id: own.id } })).originalName,
    ).toBe("tocado");

    await expect(
      withSpaceAccess(
        prisma,
        { userId: bea.user.id },
        shared.id,
        "read",
        [{ kind: "notification", id: note.id }],
        async () => {
          await prisma.notification.update({
            where: { id: note.id },
            data: { readAt: new Date() },
          });
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(
      (await prisma.notification.findUniqueOrThrow({ where: { id: note.id } })).readAt,
    ).toBeNull();

    await expect(
      withSpaceAccess(
        prisma,
        { userId: ada.user.id },
        ada.space.id,
        "write",
        [{ kind: "space", id: shared.id }],
        async () => undefined,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    await withSpaceAccess(
      prisma,
      { userId: ada.user.id },
      ada.space.id,
      "read",
      [{ kind: "space", id: ada.space.id }],
      async () => undefined,
    );

    const unknown = { kind: "widget", id: randomUUID() } as unknown as SpaceRef;
    await expect(
      withSpaceAccess(
        prisma,
        { userId: ada.user.id },
        ada.space.id,
        "read",
        [unknown],
        async () => undefined,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("si la membresía desaparece a la vez, no queda una escritura a medias", async () => {
    const ada = await makeUser("ada@example.test", "Ada");
    const bea = await makeUser("bea@example.test", "Bea");
    const shared = await prisma.space.create({
      data: { name: "Compartido", type: "shared", ownerId: ada.user.id },
    });
    await prisma.spaceMember.create({
      data: { spaceId: shared.id, userId: ada.user.id, role: "owner" },
    });
    await prisma.spaceMember.create({
      data: { spaceId: shared.id, userId: bea.user.id, role: "editor" },
    });

    for (let i = 0; i < 6; i++) {
      await prisma.space.update({ where: { id: shared.id }, data: { name: "Compartido" } });
      await prisma.spaceMember.upsert({
        where: { spaceId_userId: { spaceId: shared.id, userId: bea.user.id } },
        create: { spaceId: shared.id, userId: bea.user.id, role: "editor" },
        update: { role: "editor" },
      });
      const write = withSpaceAccess(
        prisma,
        { userId: bea.user.id },
        shared.id,
        "write",
        [],
        async (tx, access) => {
          await tx.space.update({ where: { id: access.spaceId }, data: { name: "Escrito" } });
        },
      );
      const removal = prisma.spaceMember.deleteMany({
        where: { spaceId: shared.id, userId: bea.user.id },
      });
      const [accessResult] = await Promise.allSettled([write, removal]);
      const name = (await prisma.space.findUniqueOrThrow({ where: { id: shared.id } })).name;
      if (accessResult.status === "fulfilled") {
        expect(name).toBe("Escrito");
      } else {
        expect(accessResult.reason).toBeInstanceOf(NotFoundError);
        expect(name).toBe("Compartido");
      }
    }
  });
});

describe("rutas existentes y puerta HTTP", () => {
  it("el logout de B no borra la sesión de A aunque el cuerpo traiga su id", async () => {
    const ada = await makeUser("ada@example.test", "Ada");
    const bea = await makeUser("bea@example.test", "Bea");
    const a = await createSession(prisma, { userId: ada.user.id, ip: SOCKET, userAgent: null });
    const b = await createSession(prisma, { userId: bea.user.id, ip: SOCKET, userAgent: null });
    const res = await logout(
      request(
        "/api/v1/auth/logout",
        { sessionId: a.sessionId, userId: ada.user.id, spaceId: ada.space.id },
        { cookie: `${SESSION_COOKIE}=${b.token}` },
      ),
    );
    expect(res.status).toBe(204);
    expect(await prisma.session.findUnique({ where: { id: a.sessionId } })).not.toBeNull();
    expect(await prisma.session.findUnique({ where: { id: b.sessionId } })).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("login y registro rechazan un spaceId o userId de otro y no tocan sus filas", async () => {
    const ada = await makeUser("ada@example.test", "Ada");
    const before = await prisma.space.findUniqueOrThrow({ where: { id: ada.space.id } });
    const badLogin = await login(
      request("/api/v1/auth/login", {
        email: "ada@example.test",
        password: "fake-login-pass-0123",
        spaceId: ada.space.id,
        userId: ada.user.id,
        role: "owner",
      }),
    );
    expect(badLogin.status).toBe(400);
    expect(await badLogin.text()).not.toContain(ada.space.id);
    const badRegister = await register(
      request("/api/v1/auth/register", {
        email: "otra@example.test",
        password: "fake-login-pass-0123",
        displayName: "Otra",
        userId: ada.user.id,
        spaceId: ada.space.id,
      }),
    );
    expect(badRegister.status).toBe(400);
    expect(await badRegister.text()).not.toContain(ada.user.id);
    const after = await prisma.space.findUniqueOrThrow({ where: { id: ada.space.id } });
    expect(after.name).toBe(before.name);
    expect(after.updatedAt.toISOString()).toBe(before.updatedAt.toISOString());
    expect(await prisma.session.count()).toBe(0);
    expect(await prisma.user.count()).toBe(1);
  });

  it("la puerta trata igual la cookie ausente, inválida, caducada y revocada", async () => {
    const ada = await makeUser("ada@example.test", "Ada");
    const session = await createSession(prisma, { userId: ada.user.id, ip: null, userAgent: null });
    const path = `/api/v1/spaces/${ada.space.id}`;

    const missing = await gate(gateRequest(path));
    const malformed = await gate(gateRequest(path, "no-token"));
    expect(missing.status).toBe(401);
    const missingBody = await missing.json();
    expect(await malformed.json()).toEqual(missingBody);
    expect(JSON.stringify(missingBody)).not.toContain(ada.space.id);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect(missing.headers.get("x-content-type-options")).toBe("nosniff");

    await prisma.session.update({
      where: { id: session.sessionId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await gate(gateRequest(path, session.token));
    expect(await expired.json()).toEqual(missingBody);
    expect(await prisma.session.count()).toBe(1);

    await prisma.session.update({
      where: { id: session.sessionId },
      data: { expiresAt: new Date(Date.now() + 60_000) },
    });
    await prisma.session.delete({ where: { id: session.sessionId } });
    const revoked = await gate(gateRequest(path, session.token));
    expect(await revoked.json()).toEqual(missingBody);

    await createSession(prisma, { userId: ada.user.id, ip: null, userAgent: null });
    await prisma.user.update({ where: { id: ada.user.id }, data: { status: "disabled" } });
    // El trigger ya vació las sesiones. createSession no vuelve a insertar (CR-49-1);
    // la fila se planta para seguir ejerciendo la lectura de F1-04.
    const lateToken = newSessionToken();
    await prisma.session.create({
      data: {
        userId: ada.user.id,
        tokenHash: hashSessionToken(lateToken),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    expect(await prisma.session.count({ where: { userId: ada.user.id } })).toBe(1);
    const inactive = await gate(gateRequest(path, lateToken));
    expect(await inactive.json()).toEqual(missingBody);
    expect(await prisma.session.count({ where: { userId: ada.user.id } })).toBe(0);

    await prisma.user.update({ where: { id: ada.user.id }, data: { status: "active" } });
    const ok = await createSession(prisma, { userId: ada.user.id, ip: null, userAgent: null });
    const allowed = await gate(gateRequest(path, ok.token));
    expect(allowed.status).toBe(404);
    const body = await allowed.json();
    expect(body).toEqual({ error: { code: "NOT_FOUND", message: "No encontrado" } });
    expect(JSON.stringify(body)).not.toContain(ada.space.id);
    expect(JSON.stringify(body)).not.toContain("ada@example.test");

    const pageOk = await gate(gateRequest("/cuenta", ok.token));
    expect(pageOk.status).toBe(404);
    expect(await pageOk.text()).toBe("No encontrado");
    const page = await gate(gateRequest("/cuenta"));
    expect(page.status).toBe(303);
    const location = new URL(page.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
    expect(location.search).toBe("");
    expect(location.href).not.toContain(ok.token);
  });

  it("un POST con contraseña a una ruta privada no la devuelve", async () => {
    const secret = "fake-body-pass-0123";
    const res = await gate(
      new Request("http://127.0.0.1:3000/acceso-interno", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-mylifeos-path": "/api/v1/spaces/01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70",
        },
        body: JSON.stringify({ password: secret, spaceId: "01936a3e-8c2b-7a4d-8e2a-1b3c4d5e6f70" }),
      }),
    );
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain(secret);
  });
});
