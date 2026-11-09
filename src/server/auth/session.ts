// Sesiones opacas (D-003, ARCHITECTURE §6). El token solo viaja en la cookie;
// en la base se guarda su SHA-256. Cada login crea una fila nueva.
import { createHash, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

export const SESSION_COOKIE = "mlos_session";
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

/** 32 bytes en base64url: 43 caracteres, sin `=` ni `+` ni `/`. */
export function isSessionToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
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

/** Lee la cookie de sesión sin registrarla. Un valor mal codificado se ignora. */
export function sessionTokenFromRequest(req: Request): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== SESSION_COOKIE) continue;
    const raw = part.slice(eq + 1).trim();
    if (raw.length > 128) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return null;
    }
  }
  return null;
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

export async function createSession(
  db: SessionDb,
  input: { userId: string; ip: string | null; userAgent: string | null; now?: Date },
): Promise<CreatedSession> {
  const now = input.now ?? new Date();
  const token = newSessionToken();
  const row = await db.session.create({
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
  expiresAt: Date;
}

/**
 * Sesión vigente: token con forma válida, hash presente, no caducada, usuario activo
 * y no borrado. Una caducada o revocada no da sesión (la redirección de rutas es F1-05).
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
      user: { select: { id: true, email: true, displayName: true, status: true, deletedAt: true } },
    },
  });
  if (!row) return null;
  // Cuenta inactiva o borrada: se revocan TODAS las sesiones de ese usuario.
  // Si no, la cookie volvería a valer al reactivar la cuenta (CR-48-2).
  // No hay servicio de baja (F1-05): esto solo ocurre al observar el estado.
  // Ese servicio tendrá que revocarlas también aunque nadie presente la cookie.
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
