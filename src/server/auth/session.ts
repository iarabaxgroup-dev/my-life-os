// Sesiones opacas (D-003, ARCHITECTURE §6). El token solo viaja en la cookie;
// en la base se guarda su SHA-256. Cada login crea una fila nueva.
import { createHash, randomBytes } from "node:crypto";
import type { InstanceRole, Prisma, PrismaClient } from "@prisma/client";
import { UnauthenticatedError } from "@/core/errors";
import { accountAcceptsSession, lockAccountRow } from "./account-row";
import { isSessionToken } from "./session-cookie";

export { SESSION_COOKIE, isSessionToken, sessionTokenFromRequest } from "./session-cookie";

/** 30 días deslizantes (ARCHITECTURE §6). */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;
/** No se reescribe la fila en cada request: como mucho una vez por hora. */
const SLIDE_AFTER_MS = 60 * 60 * 1000;
const TOKEN_BYTES = 32;

type SessionDb = PrismaClient | Prisma.TransactionClient;

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function newSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/**
 * `Secure` solo con HTTPS (D-015). En local, `APP_URL` es `http://127.0.0.1` y la
 * cookie no lleva `Secure`; con `LAN_ACCESS` la URL ya es `https://` y sí lo lleva.
 * SameSite=Lax y HttpOnly siempre. Sin `Domain`: la cookie es solo del host.
 */
export function sessionCookieOptions(appUrl: string, maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    secure: appUrl.startsWith("https://"),
    path: "/",
    maxAge,
  };
}

export function sanitizeUserAgent(value: string | null): string | null {
  if (!value) return null;
  const clean = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (!clean) return null;
  return clean.slice(0, 256);
}

export interface CreatedSession {
  sessionId: string;
  token: string;
  expiresAt: Date;
}

/**
 * Inserta la sesión en la misma transacción que bloquea y relee la cuenta.
 * Si el llamador ya está en una transacción (el login), se usa esa. Si no,
 * se abre una. No inserta si la cuenta no está activa o está borrada.
 * El 401 del login sigue siendo el mensaje genérico de credenciales: esta
 * función no lo sustituye.
 */
export async function createSession(
  db: SessionDb,
  input: { userId: string; ip: string | null; userAgent: string | null; now?: Date },
): Promise<CreatedSession> {
  if (isRootClient(db)) return db.$transaction((tx) => insertLockedSession(tx, input));
  return insertLockedSession(db, input);
}

function isRootClient(db: SessionDb): db is PrismaClient {
  return "$transaction" in db;
}

async function insertLockedSession(
  tx: Prisma.TransactionClient,
  input: { userId: string; ip: string | null; userAgent: string | null; now?: Date },
): Promise<CreatedSession> {
  const locked = await lockAccountRow(tx, input.userId);
  if (!accountAcceptsSession(locked)) throw new UnauthenticatedError();
  const now = input.now ?? new Date();
  const token = newSessionToken();
  const row = await tx.session.create({
    data: {
      userId: input.userId,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      ip: input.ip,
      userAgent: sanitizeUserAgent(input.userAgent),
      lastSeenAt: now,
    },
    select: { id: true, expiresAt: true },
  });
  return { sessionId: row.id, token, expiresAt: row.expiresAt };
}

export interface ActiveSession {
  sessionId: string;
  userId: string;
  email: string;
  displayName: string;
  instanceRole: InstanceRole;
  expiresAt: Date;
}

/**
 * Sesión vigente: token con forma válida, hash presente, no caducada, usuario activo
 * y no borrado. Una caducada o revocada no da sesión. La puerta de rutas usa este resultado.
 */
export async function readSession(
  db: PrismaClient,
  token: string | null,
  now = new Date(),
): Promise<ActiveSession | null> {
  if (!token || !isSessionToken(token)) return null;
  const row = await db.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          instanceRole: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  });
  if (!row) return null;
  // D-034, garantía de F1-04: si ESTA lectura observa la cuenta inactiva o borrada,
  // revoca todas sus sesiones y no vuelven al reactivar. No cubre la transición que
  // nadie observa (eso es el trigger de F1-05 al cambiar status o deletedAt). No
  // tratar este camino como si F1-04 ya invalidara las sesiones sin una lectura.
  if (row.user.deletedAt !== null || row.user.status !== "active") {
    await db.session.deleteMany({ where: { userId: row.userId } });
    return null;
  }
  if (row.expiresAt.getTime() <= now.getTime()) return null;

  let expiresAt = row.expiresAt;
  if (now.getTime() - row.lastSeenAt.getTime() >= SLIDE_AFTER_MS) {
    expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    try {
      await db.session.update({
        where: { id: row.id },
        data: { lastSeenAt: now, expiresAt },
      });
    } catch {
      return null;
    }
  }
  return {
    sessionId: row.id,
    userId: row.user.id,
    email: row.user.email,
    displayName: row.user.displayName,
    instanceRole: row.user.instanceRole,
    expiresAt,
  };
}

/** Borra la fila de esa cookie, si existe. No distingue «no había sesión» de «la había». */
export async function revokeSessionByToken(
  db: PrismaClient,
  token: string | null,
  ctx: { ip: string },
): Promise<void> {
  if (!token || !isSessionToken(token)) return;
  const existing = await db.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: { id: true, userId: true },
  });
  if (!existing) return;
  await db.$transaction(async (tx) => {
    await tx.session.delete({ where: { id: existing.id } });
    await tx.auditLog.create({
      data: {
        userId: existing.userId,
        action: "auth.logout",
        entityType: "Session",
        entityId: existing.id,
        ip: ctx.ip,
        metadata: {},
      },
    });
  });
}
