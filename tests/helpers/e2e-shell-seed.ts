// Datos sintéticos para el e2e del app shell (F1-11). Solo la BD efímera de
// scripts/e2e-server.mts (credenciales locales de prueba). Nunca datos reales.
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

// Mismo usuario local de prueba que scripts/e2e-server.mts (no es un secreto).
const LOCAL_TEST_ROLE = "e2e";
export const E2E_DB_URL = `postgresql://${LOCAL_TEST_ROLE}:${LOCAL_TEST_ROLE}@127.0.0.1:${process.env.E2E_PG_PORT ?? 54329}/mylifeos_e2e`;

export function newPrisma(): PrismaClient {
  return new PrismaClient({ datasourceUrl: E2E_DB_URL });
}

export function syntheticToken(): string {
  return randomBytes(32).toString("base64url");
}

function hash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export interface SeededAccount {
  userId: string;
  spaceId: string | null;
  token: string;
}

/** Usuario + Space personal opcional + membresía + sesión vigente. Contraseña inutilizable. */
export async function seedAccount(
  db: PrismaClient,
  opts: { email: string; spaceName: string | null; expired?: boolean },
): Promise<SeededAccount> {
  const user = await db.user.create({
    data: {
      email: opts.email,
      passwordHash: "x-no-es-un-hash",
      displayName: `Sintético ${opts.email.split("@")[0]}`,
      passwordNormalization: "nfc",
    },
  });
  let spaceId: string | null = null;
  if (opts.spaceName !== null) {
    const space = await db.space.create({
      data: { name: opts.spaceName, type: "personal", ownerId: user.id },
    });
    await db.spaceMember.create({ data: { spaceId: space.id, userId: user.id, role: "owner" } });
    spaceId = space.id;
  }
  const token = syntheticToken();
  const now = Date.now();
  await db.session.create({
    data: {
      userId: user.id,
      tokenHash: hash(token),
      expiresAt: new Date(opts.expired ? now - 60_000 : now + 24 * 3600 * 1000),
      lastSeenAt: new Date(now),
    },
  });
  return { userId: user.id, spaceId, token };
}
