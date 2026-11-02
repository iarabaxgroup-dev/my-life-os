// Solo servidor. F1-03: registro del primer usuario (owner) y cierre del registro abierto.
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { ForbiddenError, ValidationError } from "@/core/errors";
import { logger as defaultLogger, type Logger } from "@/core/logger";
import { hashPassword } from "./password";

export const PASSWORD_MIN = 12;
/** Tope para no hashear entradas enormes (DoS con Argon2). */
export const PASSWORD_MAX = 128;

/**
 * Los mensajes son fijos: nunca incluyen el valor recibido. `ValidationError.fromZod`
 * solo copia path/code/message, así que la contraseña no vuelve al cliente.
 */
export const registerSchema = z.strictObject({
  email: z
    .string({ error: "El correo es obligatorio" })
    .trim()
    .toLowerCase()
    .max(254, "El correo es demasiado largo")
    .pipe(z.email({ error: "El correo no es válido" })),
  password: z
    .string({ error: "La contraseña es obligatoria" })
    .min(PASSWORD_MIN, `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres`)
    .max(PASSWORD_MAX, `La contraseña no puede superar ${PASSWORD_MAX} caracteres`),
  displayName: z
    .string({ error: "El nombre es obligatorio" })
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(80, "El nombre no puede superar 80 caracteres"),
  // Registro por invitación: F1-09.
  invitationToken: z.string().min(1).max(512).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export interface RegisteredUser {
  id: string;
  email: string;
  displayName: string;
  spaceId: string;
}

/** Mensaje único para cualquier registro rechazado: no revela si el correo existe. */
export const REGISTRATION_CLOSED = "El registro está cerrado. Necesitas una invitación";

/** Clave fija del advisory lock que serializa el registro del primer usuario. */
const FIRST_USER_LOCK = 7_310_301;

export function parseRegisterInput(input: unknown): RegisterInput {
  const r = registerSchema.safeParse(input);
  if (!r.success) throw ValidationError.fromZod(r.error.issues, "Datos de registro no válidos");
  return r.data;
}

/**
 * Registra el primer usuario de la instancia como `admin`, con su Space personal
 * (owner, D-005/D-029), su `SpaceMember` owner y sus preferencias por defecto, todo
 * en una transacción. Si ya existe algún usuario (incluidos los borrados lógicamente)
 * → 403. Es seguro ante concurrencia: un `pg_advisory_xact_lock` serializa la
 * comprobación y la inserción, así que de N registros simultáneos solo uno gana.
 *
 * No crea sesión: TODO(F1-04).
 */
export async function registerFirstUser(
  db: PrismaClient,
  input: unknown,
  log: Logger = defaultLogger,
): Promise<RegisteredUser> {
  const data = parseRegisterInput(input);

  if (data.invitationToken !== undefined) {
    // TODO(F1-09): aceptar invitaciones válidas. Hasta entonces no hay ninguna válida.
    log.warn("auth.register.rejected", { reason: "invitations_not_available" });
    throw new ForbiddenError(REGISTRATION_CLOSED);
  }

  // Comprobación previa barata: si el registro ya está cerrado no se calcula Argon2
  // (evita usar el endpoint para gastar CPU). La comprobación que cuenta es la del lock.
  if ((await db.user.count()) > 0) {
    log.warn("auth.register.rejected", { reason: "registration_closed" });
    throw new ForbiddenError(REGISTRATION_CLOSED);
  }

  const passwordHash = await hashPassword(data.password);

  const created = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${FIRST_USER_LOCK}::bigint)`;
      if ((await tx.user.count()) > 0) return null;

      const user = await tx.user.create({
        data: {
          email: data.email,
          passwordHash,
          displayName: data.displayName,
          instanceRole: "admin",
        },
      });
      const space = await tx.space.create({
        data: { name: "Personal", type: "personal", ownerId: user.id },
      });
      await tx.spaceMember.create({
        data: { spaceId: space.id, userId: user.id, role: "owner" },
      });
      await tx.userPreference.create({ data: { userId: user.id } });
      // TODO(D-023/F1-04): guardar la IP del cliente resuelta según TRUSTED_PROXY.
      await tx.auditLog.create({
        data: {
          userId: user.id,
          spaceId: space.id,
          action: "auth.register",
          entityType: "User",
          entityId: user.id,
          metadata: { firstUser: true },
        },
      });
      return { id: user.id, email: user.email, displayName: user.displayName, spaceId: space.id };
    },
    { timeout: 15_000 },
  );

  if (created === null) {
    log.warn("auth.register.rejected", { reason: "registration_closed" });
    throw new ForbiddenError(REGISTRATION_CLOSED);
  }
  log.info("auth.register", { userId: created.id, spaceId: created.spaceId, firstUser: true });
  return created;
}
