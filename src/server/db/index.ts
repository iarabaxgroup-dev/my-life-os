import { PrismaClient } from "@prisma/client";

/**
 * No hay listados de dominio. El conteo que abre el registro NO filtra `deletedAt` (D-031).
 * El acceso a un Space sí exige cuenta activa y Space sin borrar (`requireSpaceAccess`).
 * No hay API HTTP de baja: las transiciones internas y el trigger están en F1-05
 * (docs/proposals/D-035-transiciones-cuenta.md). Un `delete` directo de un owner sigue
 * chocando con 23001; `toHttpError` lo traduce a 409 (D-029). El REVOKE de AuditLog es F1-16.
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
