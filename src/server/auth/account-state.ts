// Transiciones de cuenta (D-034, F1-05). No hay API HTTP: el contrato no dice
// quién puede llamarlas, ni el cuerpo, ni el rol. Estas funciones son el camino
// interno. El trigger de la migración borra las sesiones aunque el UPDATE llegue
// por otro sitio (Prisma directo o SQL). Ver docs/proposals/D-035-transiciones-cuenta.md.
import type { PrismaClient } from "@prisma/client";
import { NotFoundError } from "@/core/errors";
import { isUuid } from "./ids";

export type AccountTransition = "deactivate" | "reactivate" | "retire" | "restore";
export type TransitionResult = "changed" | "unchanged";

/**
 * Cambia un solo campo y, si el valor cambia, borra todas las sesiones en la
 * misma transacción. Un no-op no las borra. Reactivar no quita `deletedAt`.
 * Restaurar no cambia `status`. El login nuevo solo vale con las dos condiciones
 * que ya exige F1-04: `active` y `deletedAt` nulo.
 */
export async function transitionAccount(
  db: PrismaClient,
  userId: string,
  kind: AccountTransition,
): Promise<TransitionResult> {
  if (!isUuid(userId)) throw new NotFoundError();
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ status: string; deletedAt: Date | null }>>`
      SELECT status::text AS status, "deletedAt"
      FROM "User"
      WHERE id = ${userId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) throw new NotFoundError();

    if (kind === "deactivate") {
      if (row.status === "disabled") return "unchanged";
      await tx.user.update({ where: { id: userId }, data: { status: "disabled" } });
    } else if (kind === "reactivate") {
      if (row.status === "active") return "unchanged";
      await tx.user.update({ where: { id: userId }, data: { status: "active" } });
    } else if (kind === "retire") {
      if (row.deletedAt !== null) return "unchanged";
      await tx.user.update({ where: { id: userId }, data: { deletedAt: new Date() } });
    } else if (row.deletedAt === null) {
      return "unchanged";
    } else {
      await tx.user.update({ where: { id: userId }, data: { deletedAt: null } });
    }

    // El trigger ya las borra. Se repite aquí para que esta transacción no dependa
    // de que quien lea el código recuerde el SQL.
    await tx.session.deleteMany({ where: { userId } });
    return "changed";
  });
}

export function deactivateAccount(db: PrismaClient, userId: string): Promise<TransitionResult> {
  return transitionAccount(db, userId, "deactivate");
}

export function reactivateAccount(db: PrismaClient, userId: string): Promise<TransitionResult> {
  return transitionAccount(db, userId, "reactivate");
}

/** Baja lógica: pone `deletedAt`. No cambia `status`. */
export function retireAccount(db: PrismaClient, userId: string): Promise<TransitionResult> {
  return transitionAccount(db, userId, "retire");
}

/** Quita `deletedAt`. No cambia `status`. */
export function restoreAccount(db: PrismaClient, userId: string): Promise<TransitionResult> {
  return transitionAccount(db, userId, "restore");
}
