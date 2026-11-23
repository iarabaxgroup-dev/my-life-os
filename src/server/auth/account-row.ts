// Bloqueo de la fila de cuenta (CR-49-1). El login y createSession comparten
// esta lectura: una sesión nueva solo se inserta con la fila bloqueada,
// status active y deletedAt nulo. Un UPDATE de status o deletedAt toma
// FOR NO KEY UPDATE, que no choca con el FOR KEY SHARE de la clave ajena;
// por eso el INSERT, solo, puede colarse mientras la transición sigue abierta.
import type { Prisma, PrismaClient } from "@prisma/client";
import { isUuid } from "./ids";

export type AccountDb = PrismaClient | Prisma.TransactionClient;

export interface AccountSnapshot {
  status: string;
  deletedAt: Date | null;
}

/** Bloquea la fila hasta el fin de la transacción. null si no hay fila o el id no es un UUID. */
export async function lockAccountRow(
  db: AccountDb,
  userId: string,
): Promise<AccountSnapshot | null> {
  if (!isUuid(userId)) return null;
  const rows = await db.$queryRaw<AccountSnapshot[]>`
    SELECT status::text AS status, "deletedAt"
    FROM "User"
    WHERE id = ${userId}::uuid
    FOR UPDATE
  `;
  return rows[0] ?? null;
}

/** Sesión nueva solo con la cuenta presente, active y sin borrar. */
export function accountAcceptsSession(row: AccountSnapshot | null): boolean {
  return row !== null && row.deletedAt === null && row.status === "active";
}
