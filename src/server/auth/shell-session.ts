// Sesión del app shell (F1-11). Solo servidor.
import { cookies } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { readSession, SESSION_COOKIE, type ActiveSession } from "./session";
import { prisma } from "@/server/db";

/**
 * Misma comprobación que la puerta de F1-05 (D-034): solo vale la sesión que pasa
 * `readSession`. Una cookie con forma correcta no basta; una cuenta desactivada o
 * borrada no obtiene la página (y `readSession` revoca sus sesiones). Sin sesión,
 * `/login` sin `next` ni `returnTo`. El middleware ya niega sin cookie; esto cubre
 * también una petición que no hubiera pasado por él. `cache` de React: una sola
 * lectura por petición aunque la llamen el layout y la página.
 */
export const requireShellSession = cache(async (): Promise<ActiveSession> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? null;
  const session = await readSession(prisma, token);
  if (!session) redirect("/login");
  return session;
});
