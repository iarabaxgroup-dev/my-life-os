import { PrismaClient } from "@prisma/client";

/**
 * TODO(F1-04/F1-05): ninguna consulta filtra todavía `deletedAt` (soft-delete); hay que
 * añadir el filtro común antes de exponer listados — ver docs/DEV_NOTES.md.
 *   OJO (D-031): el conteo de usuarios que decide si el registro está abierto NO debe
 *   filtrar `deletedAt`; si lo hiciera, borrar un usuario volvería a abrir el registro.
 * TODO(F1-04/F1-05): no existe servicio de baja de usuario; un `delete` directo de User falla
 * con 23001 (Space.owner es onDelete: Restrict) sin traducir a error de dominio — ver docs/DEV_NOTES.md.
 *
 * Cliente Prisma único por proceso. En desarrollo se guarda en globalThis para que la
 * recarga en caliente de Next no abra una conexión nueva en cada cambio.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
