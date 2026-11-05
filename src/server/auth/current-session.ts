// Solo servidor. Sesión de la petición actual, a partir de la cookie.
import { cookies } from "next/headers";
import { prisma } from "@/server/db";
import { SESSION_COOKIE, findSessionByToken, type ActiveSession } from "./session";

/** Null si no hay cookie, la sesión no vale o la base no responde. */
export async function getRequestSession(): Promise<ActiveSession | null> {
  try {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    return await findSessionByToken(prisma, token);
  } catch {
    return null;
  }
}
