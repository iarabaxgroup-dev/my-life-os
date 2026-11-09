// Autorización por Space (D-020, D-022, ARCHITECTURE §6). El userId sale de la
// sesión, nunca del cliente. El rol sale de SpaceMember. Un admin de instancia
// no salta la membresía.
import type { Prisma, PrismaClient, SpaceRole } from "@prisma/client";
import { ForbiddenError, NotFoundError } from "@/core/errors";
import { isUuid } from "./ids";

type AccessDb = PrismaClient | Prisma.TransactionClient;

/** `read`: viewer, editor u owner. `write`: editor u owner. La matriz por módulo no está decidida. */
export type SpacePermission = "read" | "write";

export interface AccessContext {
  /** Identificador de la sesión ya verificada. Esta interfaz no tiene rol ni spaceId. */
  userId: string;
}

export interface SpaceAccess {
  userId: string;
  spaceId: string;
  role: SpaceRole;
}

/** Ids que hoy existen y cuelgan de un Space. Una clase desconocida se rechaza. */
export type SpaceRef =
  | { kind: "space"; id: string }
  | { kind: "file"; id: string }
  | { kind: "notification"; id: string };

function allows(role: string, permission: SpacePermission): role is SpaceRole {
  if (role !== "owner" && role !== "editor" && role !== "viewer") return false;
  if (permission === "read") return true;
  return role === "owner" || role === "editor";
}

/**
 * Membresía vigente del usuario sobre ese Space. 404 idéntico si el id no es un
 * UUID, el Space no existe, está borrado, no hay fila de miembro, o la cuenta no
 * está activa. 403 solo si la membresía existe y el rol de la base no alcanza:
 * no nombra el Space. No lee el Space ajeno para explicar el rechazo.
 */
export async function requireSpaceAccess(
  db: AccessDb,
  ctx: AccessContext,
  spaceId: string,
  permission: SpacePermission,
): Promise<SpaceAccess> {
  if (!isUuid(ctx.userId) || !isUuid(spaceId)) throw new NotFoundError();
  const rows = await db.$queryRaw<Array<{ role: string }>>`
    SELECT m.role::text AS role
    FROM "SpaceMember" m
    INNER JOIN "Space" s ON s.id = m."spaceId"
    INNER JOIN "User" u ON u.id = m."userId"
    WHERE m."spaceId" = ${spaceId}::uuid
      AND m."userId" = ${ctx.userId}::uuid
      AND s."deletedAt" IS NULL
      AND u."deletedAt" IS NULL
      AND u.status = 'active'::"UserStatus"
    FOR UPDATE OF m, s, u
  `;
  const role = rows[0]?.role;
  if (!role) throw new NotFoundError();
  if (!allows(role, permission)) throw new ForbiddenError();
  return { userId: ctx.userId, spaceId, role };
}

/**
 * Cada id recibido tiene que ser de este Space y no estar borrado. Si falta,
 * es de otro Space o la clase no está en la lista, 404 y no se devuelve la fila.
 * `space` no consulta otro Space: o es el autorizado, o 404.
 */
export async function assertSameSpace(
  db: AccessDb,
  spaceId: string,
  refs: readonly SpaceRef[],
): Promise<void> {
  for (const ref of refs) {
    if (!isUuid(ref.id)) throw new NotFoundError();
    if (ref.kind === "space") {
      if (ref.id !== spaceId) throw new NotFoundError();
      continue;
    }
    if (ref.kind === "file") {
      const rows = await db.$queryRaw<Array<{ id: string }>>`
        SELECT id::text AS id
        FROM "FileObject"
        WHERE id = ${ref.id}::uuid
          AND "spaceId" = ${spaceId}::uuid
          AND "deletedAt" IS NULL
        FOR UPDATE
      `;
      if (rows.length !== 1) throw new NotFoundError();
      continue;
    }
    if (ref.kind === "notification") {
      const rows = await db.$queryRaw<Array<{ id: string }>>`
        SELECT id::text AS id
        FROM "Notification"
        WHERE id = ${ref.id}::uuid
          AND "spaceId" = ${spaceId}::uuid
        FOR UPDATE
      `;
      if (rows.length !== 1) throw new NotFoundError();
      continue;
    }
    throw new NotFoundError();
  }
}

/**
 * Comprueba el acceso y los ids, y solo entonces ejecuta `fn`, en la misma
 * transacción. Si el acceso falla, `fn` no se llama y no hay escritura.
 */
export async function withSpaceAccess<T>(
  db: PrismaClient,
  ctx: AccessContext,
  spaceId: string,
  permission: SpacePermission,
  refs: readonly SpaceRef[],
  fn: (tx: Prisma.TransactionClient, access: SpaceAccess) => Promise<T>,
): Promise<T> {
  if (!isUuid(ctx.userId) || !isUuid(spaceId)) throw new NotFoundError();
  return db.$transaction(async (tx) => {
    const access = await requireSpaceAccess(tx, ctx, spaceId, permission);
    await assertSameSpace(tx, access.spaceId, refs);
    return fn(tx, access);
  });
}
