// Nombre del Space activo del app shell (F1-11, D-037). Solo servidor.
import type { PrismaClient } from "@prisma/client";
import { isUuid } from "@/server/auth/ids";

/** Texto de reserva (D-031): nombre vacío, Space ausente o borrado. */
export const FALLBACK_SPACE_NAME = "Personal";

type SpaceDb = Pick<PrismaClient, "space">;

/**
 * El Space activo de F1-11 es el personal del usuario de la sesión (D-020, D-031):
 * `ownerId` y la membresía salen del `userId` ya verificado por `readSession`. No hay
 * selector ni elección persistida, y no se acepta un id del cliente (`?spaceId=`): esta
 * función no recibe otro dato. Nunca toma «el primer Space de la tabla».
 * Si la fila falta, está borrada o el nombre queda vacío, devuelve «Personal» sin error.
 * El resultado es texto plano; quien lo pinta lo trata como texto (React lo escapa).
 */
export async function activeSpaceName(db: SpaceDb, userId: string): Promise<string> {
  if (!isUuid(userId)) return FALLBACK_SPACE_NAME;
  const space = await db.space.findFirst({
    where: {
      ownerId: userId,
      type: "personal",
      deletedAt: null,
      members: { some: { userId } },
    },
    select: { name: true },
  });
  const name = space?.name.trim() ?? "";
  return name.length > 0 ? name : FALLBACK_SPACE_NAME;
}
