// Solo servidor. Sesiones opacas en BD (D-003, ARCHITECTURE §6, D-033).
import { createHash, randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

export const SESSION_COOKIE = "myos_session";
/** Caducidad deslizante: cada uso válido la empuja otros 30 días. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;
const USER_AGENT_MAX = 256;

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function cleanUserAgent(value: string | null): string | null {
  if (value === null) return null;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .slice(0, USER_AGENT_MAX)
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export interface SessionCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
}

/** `Secure` solo con HTTPS (D-015). En local por HTTP la cookie tiene que poder guardarse. */
export function sessionCookieOptions(
  appUrl: string,
  maxAge = SESSION_TTL_SECONDS,
): SessionCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl.startsWith("https://"),
    path: "/",
    maxAge,
  };
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  instanceRole: "admin" | "user";
}

export interface ActiveSession {
  sessionId: string;
  user: SessionUser;
}

/**
 * Crea la sesión y devuelve el token en claro una sola vez.
 * En la base solo se guarda su SHA-256.
 */
export async function createSession(
  db: PrismaClient,
  input: { userId: string; ip: string | null; userAgent: string | null },
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  await db.session.create({
    data: {
      userId: input.userId,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      ip: input.ip,
      userAgent: cleanUserAgent(input.userAgent),
      lastSeenAt: now,
    },
  });
  return token;
}

/** Busca la sesión, la renueva si sigue viva y descarta la de un usuario desactivado. */
export async function findSessionByToken(
  db: PrismaClient,
  token: string,
): Promise<ActiveSession | null> {
  if (token.length === 0 || token.length > 256) return null;
  const session = await db.session.findUnique({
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
  if (!session) return null;
  const usable = session.user.deletedAt === null && session.user.status === "active";
  if (!usable || session.expiresAt.getTime() <= Date.now()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  const now = new Date();
  await db.session.update({
    where: { id: session.id },
    data: { lastSeenAt: now, expiresAt: new Date(now.getTime() + SESSION_TTL_MS) },
  });
  return {
    sessionId: session.id,
    user: {
      id: session.user.id,
      email: session.user.email,
      displayName: session.user.displayName,
      instanceRole: session.user.instanceRole,
    },
  };
}

/** Borra la sesión de este token. False si ya no existía. */
export async function deleteSessionByToken(db: PrismaClient, token: string): Promise<boolean> {
  if (token.length === 0 || token.length > 256) return false;
  const result = await db.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
  return result.count > 0;
}

export function readCookie(header: string | null, name: string): string | null {
  if (header === null || header.length === 0) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}
