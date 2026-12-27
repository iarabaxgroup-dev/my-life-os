// Solo runtime Node: lo importa src/instrumentation.ts.
import { setupTokenStore } from "@/server/auth/setup-token";
import { prisma } from "@/server/db";
import { installBodyDeadline } from "@/server/http/body-deadline";
import { installSocketStamp } from "@/server/http/socket-stamp";

/**
 * D-032: mientras no haya usuarios, genera e imprime el setupToken del primer registro.
 * Si la BD no responde al arrancar, se genera en la primera petición de registro.
 */
export async function initSetupToken(): Promise<void> {
  // D-023: sella la IP del socket antes de que la ruta vea la petición.
  installSocketStamp();
  // OBS-1: corta los cuerpos que no llegan (Next los espera antes del handler).
  installBodyDeadline();
  try {
    if ((await prisma.user.count()) === 0) setupTokenStore.ensure();
  } catch {
    console.warn("[MY LIFE OS] BD no disponible al arrancar: el setupToken se generará más tarde");
  }
}
