import { PrismaClient } from "@prisma/client";

/**
 * TODO(F1-05): ninguna consulta de listado filtra todavía `deletedAt` (soft-delete).
 *   OJO (D-031): el conteo de usuarios que decide si el registro está abierto NO debe
 *   filtrar `deletedAt`; si lo hiciera, borrar un usuario volvería a abrir el registro.
 *   El login (F1-04) trata un usuario con `deletedAt` como credenciales no válidas, sin filtrar el conteo.
 * TODO(F1-05): no existe servicio de baja de usuario. Un `delete` directo de un owner sigue
 * fallando en la BD con 23001; `toHttpError` ya lo traduce a 409 (D-029). El REVOKE de AuditLog es F1-16.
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
