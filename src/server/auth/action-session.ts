// Sesión para acciones de servidor (F1-12). Misma lectura que la puerta Node (D-034).
import { cookies } from "next/headers";
import { prisma } from "@/server/db";
import { SESSION_COOKIE, readSession, type ActiveSession } from "./session";

/** Sesión vigente de la cookie de esta petición, o `null`. Nunca acepta un id del cliente. */
export async function actionSession(): Promise<ActiveSession | null> {
  const jar = await cookies();
  return readSession(prisma, jar.get(SESSION_COOKIE)?.value ?? null);
}
