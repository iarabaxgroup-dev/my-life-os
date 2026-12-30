// Solo servidor. F1-03: registro del primer usuario (owner) y cierre del registro abierto.
import { createHash } from "node:crypto";
import { Prisma, type InstanceRole, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { ForbiddenError, ValidationError } from "@/core/errors";
import { logger as defaultLogger, type Logger } from "@/core/logger";
import { hasNoControlChars, isCleanDisplayText } from "@/core/validation/text";
import { BreachCheckError, isPasswordBreached } from "./breached-password";
import { hashPassword } from "./password";
import { PASSWORD_INPUT_MAX, PASSWORD_MAX, PASSWORD_MIN, preparePassword } from "./password-policy";
import { createDefaultDesktops } from "@/modules/desktops/service";
import { createSession, type CreatedSession } from "./session";
import { setupTokenStore, type SetupTokenStore } from "./setup-token";

export { PASSWORD_INPUT_MAX, PASSWORD_MAX, PASSWORD_MIN };

/**
 * Los mensajes son fijos: nunca incluyen el valor recibido. `ValidationError.fromZod`
 * solo copia path/code/message, así que la contraseña no vuelve al cliente.
 * El correo se recorta y se pasa a minúsculas. La contraseña se lleva a NFC en
 * `parseRegisterInput` (D-033); aquí el tope es solo el de abuso, antes de normalizar.
 */
export const emailSchema = z
  .string({ error: "El correo es obligatorio" })
  .trim()
  .toLowerCase()
  .max(254, "El correo es demasiado largo")
  .refine(hasNoControlChars, "El correo contiene caracteres no permitidos")
  .pipe(z.email({ error: "El correo no es válido" }));

/** Tope de abuso de la cadena recibida. El 12–128 se aplica a la forma NFC (D-033). */
export const passwordSchema = z
  .string({ error: "La contraseña es obligatoria" })
  .max(PASSWORD_INPUT_MAX, `La contraseña no puede superar ${PASSWORD_INPUT_MAX} caracteres`);

export const registerSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
  displayName: z
    .string({ error: "El nombre es obligatorio" })
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(80, "El nombre no puede superar 80 caracteres")
    .refine(isCleanDisplayText, "El nombre contiene caracteres no permitidos"),
  // D-032: token de un solo uso impreso en el log del servidor al arrancar.
  setupToken: z.string().max(256).optional(),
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

export interface RegisterDeps {
  /** Si no se pasa, se consulta el corpus por prefijo. Los tests inyectan un doble. */
  isBreached?: (password: string) => Promise<boolean>;
  /** IP ya resuelta (D-023). `undefined` deja el AuditLog a null (solo tests antiguos). */
  clientIp?: string | null;
  /** User-Agent saneado para la sesión creada en la misma transacción (F1-09). */
  userAgent?: string | null;
  /** Reloj inyectable para pruebas deterministas de caducidad. */
  now?: Date;
}

export interface InvitedRegistrationResult {
  user: RegisteredUser & { instanceRole: InstanceRole };
  session: CreatedSession;
}

const BREACH_REJECTED =
  "Elige otra contraseña: es demasiado común o ha aparecido en una filtración";
const BREACH_UNAVAILABLE = "No se ha podido comprobar la contraseña. Inténtalo más tarde";

function canonicalPasswordIssue(
  input: unknown,
): { path: ["password"]; code: "custom"; message: string } | null {
  if (!input || typeof input !== "object") return null;
  const password = (input as { password?: unknown }).password;
  // El tope de abuso ya lo informa el schema. Aquí solo la forma NFC.
  if (typeof password !== "string" || password.length > PASSWORD_INPUT_MAX) return null;
  try {
    preparePassword(password, "nfc");
    return null;
  } catch (err) {
    if (!(err instanceof ValidationError) || !Array.isArray(err.details)) throw err;
    const message = (err.details[0] as { message?: string } | undefined)?.message;
    return {
      path: ["password"],
      code: "custom",
      message: message ?? "La contraseña no es válida",
    };
  }
}

export function parseRegisterInput(input: unknown): RegisterInput {
  const r = registerSchema.safeParse(input);
  const passwordIssue = canonicalPasswordIssue(input);
  if (!r.success || passwordIssue) {
    const err = r.success
      ? new ValidationError("Datos de registro no válidos")
      : ValidationError.fromZod(r.error.issues, "Datos de registro no válidos");
    if (!passwordIssue) throw err;
    const details = Array.isArray(err.details) ? err.details : [];
    const rest = details.filter((item) => {
      const path = (item as { path?: unknown[] }).path;
      return path?.[0] !== "password";
    });
    throw new ValidationError("Datos de registro no válidos", {
      details: [...rest, passwordIssue],
    });
  }
  // Orden D-033: NFC, luego 12–128 y controles. Lo que sigue (filtro y hash) usa esa forma.
  return { ...r.data, password: preparePassword(r.data.password, "nfc") };
}

/**
 * Registra el primer usuario de la instancia como `admin`, con su Space personal
 * (owner, D-005/D-029), su `SpaceMember` owner y sus preferencias por defecto, todo
 * en una transacción. Si ya existe algún usuario (incluidos los borrados lógicamente)
 * → 403. Es seguro ante concurrencia: un `pg_advisory_xact_lock` serializa la
 * comprobación y la inserción, así que de N registros simultáneos solo uno gana.
 *
 * Exige el `setupToken` de un solo uso (D-032), que se invalida dentro de la misma
 * transacción que crea el usuario.
 *
 * La sesión y la cookie las pone la ruta (F1-04), no esta función.
 * D-033: `parseRegisterInput` deja la contraseña en NFC y aquí se guarda la marca `nfc`.
 */
export async function registerFirstUser(
  db: PrismaClient,
  input: unknown,
  log: Logger = defaultLogger,
  setup: SetupTokenStore = setupTokenStore,
  deps: RegisterDeps = {},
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

  // D-032: sin setupToken válido → mismo 403 genérico, también antes de gastar Argon2.
  setup.ensure();
  if (!setup.matches(data.setupToken)) {
    log.warn("auth.register.rejected", { reason: "setup_token_invalid" });
    throw new ForbiddenError(REGISTRATION_CLOSED);
  }

  await rejectIfBreached(data.password, log, deps);

  const passwordHash = await hashPassword(data.password);
  let consumedToken: string | null = null;

  const created = await db
    .$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${FIRST_USER_LOCK}::bigint)`;
        if ((await tx.user.count()) > 0) return null;
        // Bajo el lock: otra petición concurrente con el mismo token ya no puede usarlo.
        if (!setup.matches(data.setupToken)) return null;
        consumedToken = setup.peek();
        setup.consume();

        const user = await tx.user.create({
          data: {
            email: data.email,
            passwordHash,
            passwordNormalization: "nfc",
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
        await createDefaultDesktops(tx, { userId: user.id, spaceId: space.id });
        await tx.auditLog.create({
          data: {
            userId: user.id,
            spaceId: space.id,
            action: "auth.register",
            entityType: "User",
            entityId: user.id,
            ip: deps.clientIp ?? null,
            metadata: { firstUser: true },
          },
        });
        return { id: user.id, email: user.email, displayName: user.displayName, spaceId: space.id };
      },
      { timeout: 15_000 },
    )
    .catch((err: unknown) => {
      // La transacción no se confirmó: el token vuelve a valer.
      if (consumedToken !== null) setup.restore(consumedToken);
      throw err;
    });

  if (created === null) {
    log.warn("auth.register.rejected", { reason: "registration_closed" });
    throw new ForbiddenError(REGISTRATION_CLOSED);
  }
  log.info("auth.register", { userId: created.id, spaceId: created.spaceId, firstUser: true });
  return created;
}

/** Antes de Argon2. No registra la contraseña ni el prefijo del hash. */
async function rejectIfBreached(password: string, log: Logger, deps: RegisterDeps): Promise<void> {
  let breached = false;
  try {
    breached = deps.isBreached
      ? await deps.isBreached(password)
      : await isPasswordBreached(password);
  } catch (err) {
    if (err instanceof BreachCheckError) {
      log.warn("auth.register.rejected", { reason: "breach_check_unavailable" });
      throw new ValidationError(BREACH_UNAVAILABLE);
    }
    throw err;
  }
  if (breached) {
    log.warn("auth.register.rejected", { reason: "breached_password" });
    throw new ValidationError(BREACH_REJECTED);
  }
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * F1-09: acepta una invitación vigente y crea User + Space personal + SpaceMember +
 * UserPreference + Session + AuditLog en una única transacción atómica.
 *
 * Orden de seguridad:
 * 1. Validación Zod + NFC (D-033) + comprobación de filtración antes de tocar la invitación
 *    (un fallo de contraseña nunca quema `acceptedAt`).
 * 2. Comprobación previa barata sin enumeración (mismo 403 genérico para token ausente,
 *    inválido, revocado, caducado, usado o correo distinto).
 * 3. Consumo atómico `updateMany({ where: { tokenHash, email, acceptedAt: null, expiresAt: { gt: now } } })`
 *    exigiendo `count === 1` dentro de `$transaction`.
 */
export async function registerWithInvitation(
  db: PrismaClient,
  input: unknown,
  log: Logger = defaultLogger,
  deps: RegisterDeps = {},
): Promise<InvitedRegistrationResult> {
  const data = parseRegisterInput(input);
  if (!data.invitationToken || data.setupToken !== undefined) {
    log.warn("auth.register.rejected", { reason: "invitation_invalid" });
    throw new ForbiddenError(REGISTRATION_CLOSED);
  }

  // D-033: validar filtraciones ANTES de tocar la invitación para no quemar el token.
  await rejectIfBreached(data.password, log, deps);

  const now = deps.now ?? new Date();
  const tokenHash = sha256Hex(data.invitationToken);

  // Comprobación previa barata: evita gastar Argon2 en tokens inválidos, caducados o ajenos.
  const preview = await db.invitation.findUnique({
    where: { tokenHash },
    select: { id: true, email: true, acceptedAt: true, expiresAt: true },
  });
  if (
    !preview ||
    preview.acceptedAt !== null ||
    preview.expiresAt.getTime() <= now.getTime() ||
    preview.email.toLowerCase() !== data.email
  ) {
    log.warn("auth.register.rejected", { reason: "invitation_invalid" });
    throw new ForbiddenError(REGISTRATION_CLOSED);
  }

  const passwordHash = await hashPassword(data.password);

  let created: InvitedRegistrationResult | null;
  try {
    created = await db.$transaction(
      async (tx) => {
        const consumed = await tx.invitation.updateMany({
          where: {
            tokenHash,
            email: data.email,
            acceptedAt: null,
            expiresAt: { gt: now },
          },
          data: { acceptedAt: now },
        });
        if (consumed.count !== 1) return null;

        const invitation = await tx.invitation.findUnique({
          where: { tokenHash },
          select: { id: true, role: true, invitedById: true },
        });
        if (!invitation) throw new ForbiddenError(REGISTRATION_CLOSED);

        const existingUser = await tx.user.findUnique({
          where: { email: data.email },
          select: { id: true },
        });
        if (existingUser) throw new ForbiddenError(REGISTRATION_CLOSED);

        const user = await tx.user.create({
          data: {
            email: data.email,
            passwordHash,
            passwordNormalization: "nfc",
            displayName: data.displayName,
            instanceRole: invitation.role,
          },
        });
        const space = await tx.space.create({
          data: { name: "Personal", type: "personal", ownerId: user.id },
        });
        await tx.spaceMember.create({
          data: { spaceId: space.id, userId: user.id, role: "owner" },
        });
        await tx.userPreference.create({ data: { userId: user.id } });
        await createDefaultDesktops(tx, { userId: user.id, spaceId: space.id });

        const session = await createSession(tx, {
          userId: user.id,
          ip: deps.clientIp ?? null,
          userAgent: deps.userAgent ?? null,
          now,
        });

        await tx.auditLog.create({
          data: {
            userId: user.id,
            spaceId: space.id,
            action: "auth.invitation.accepted",
            entityType: "Invitation",
            entityId: invitation.id,
            ip: deps.clientIp ?? null,
            metadata: {
              role: invitation.role,
              invitedById: invitation.invitedById,
            },
          },
        });

        return {
          user: {
            id: user.id,
            email: user.email,
            displayName: user.displayName,
            spaceId: space.id,
            instanceRole: user.instanceRole,
          },
          session,
        };
      },
      { timeout: 15_000 },
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      log.warn("auth.register.rejected", { reason: "invitation_conflict" });
      throw new ForbiddenError(REGISTRATION_CLOSED);
    }
    throw err;
  }

  if (created === null) {
    log.warn("auth.register.rejected", { reason: "invitation_invalid" });
    throw new ForbiddenError(REGISTRATION_CLOSED);
  }

  log.info("auth.invitation.accepted", {
    userId: created.user.id,
    spaceId: created.user.spaceId,
    role: created.user.instanceRole,
  });
  return created;
}
