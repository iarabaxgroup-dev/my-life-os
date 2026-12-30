// Solo servidor. F1-09: gestión de invitaciones y roles de instancia (admin | user).
// El token CSPRNG (256 bits) nunca se guarda en claro ni en AuditLog: solo su SHA-256.
import { createHash, randomBytes } from "node:crypto";
import type { InstanceRole, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/core/errors";
import { logger as defaultLogger, type Logger } from "@/core/logger";
import { isUuid } from "./ids";
import { emailSchema } from "./register";
import type { ActiveSession } from "./session";

export const INVITATION_TOKEN_BYTES = 32;
export const INVITATION_TTL_DAYS_DEFAULT = 7;
export const INVITATION_TTL_DAYS_MIN = 1;
export const INVITATION_TTL_DAYS_MAX = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const LIST_LIMIT = 100;

export const ADMIN_FORBIDDEN_MESSAGE = "No tienes permisos de administrador";
export const INVITATION_NOT_FOUND_MESSAGE = "Invitación no encontrada";

export const createInvitationSchema = z.strictObject({
  email: emailSchema,
  role: z
    .enum(["user", "admin"], { error: "El rol debe ser user o admin" })
    .optional()
    .default("user"),
  expiresInDays: z
    .number({ error: "La caducidad debe ser un número entero" })
    .int("La caducidad debe ser un número entero")
    .min(INVITATION_TTL_DAYS_MIN, `La caducidad mínima es ${INVITATION_TTL_DAYS_MIN} día`)
    .max(INVITATION_TTL_DAYS_MAX, `La caducidad máxima es ${INVITATION_TTL_DAYS_MAX} días`)
    .optional()
    .default(INVITATION_TTL_DAYS_DEFAULT),
});

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export type InvitationStatus = "pending" | "accepted" | "expired";

export interface InvitationSummary {
  id: string;
  email: string;
  role: InstanceRole;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  invitedBy: {
    id: string;
    displayName: string;
    email: string;
  };
}

export interface CreatedInvitation {
  invitation: InvitationSummary;
  /** Token en claro de un solo envío (256 bits). Nunca se persiste ni se vuelve a devolver. */
  token: string;
}

export function newInvitationToken(): string {
  return randomBytes(INVITATION_TOKEN_BYTES).toString("base64url");
}

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function parseCreateInvitationInput(input: unknown): CreateInvitationInput {
  const parsed = createInvitationSchema.safeParse(input);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Datos de invitación no válidos");
  }
  return parsed.data;
}

/** Exige rol `admin` leído desde la base de datos en `readSession`. */
export function requireAdminRole(session: Pick<ActiveSession, "instanceRole">): void {
  if (session.instanceRole !== "admin") {
    throw new ForbiddenError(ADMIN_FORBIDDEN_MESSAGE);
  }
}

function invitationStatus(
  row: { acceptedAt: Date | null; expiresAt: Date },
  now: Date,
): InvitationStatus {
  if (row.acceptedAt !== null) return "accepted";
  if (row.expiresAt.getTime() <= now.getTime()) return "expired";
  return "pending";
}

function toInvitationSummary(
  row: {
    id: string;
    email: string;
    role: InstanceRole;
    expiresAt: Date;
    acceptedAt: Date | null;
    createdAt: Date;
    invitedBy: { id: string; displayName: string; email: string };
  },
  now: Date,
): InvitationSummary {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    status: invitationStatus(row, now),
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    invitedBy: {
      id: row.invitedBy.id,
      displayName: row.invitedBy.displayName,
      email: row.invitedBy.email,
    },
  };
}

/**
 * Crea una invitación firmada por un `admin` activo.
 * Rechaza si ya existe una cuenta con ese correo o una invitación pendiente vigente.
 */
export async function createInvitation(
  db: PrismaClient,
  actorUserId: string,
  input: unknown,
  ctx: { ip: string | null; now?: Date },
  log: Logger = defaultLogger,
): Promise<CreatedInvitation> {
  const data = parseCreateInvitationInput(input);
  const now = ctx.now ?? new Date();
  const token = newInvitationToken();
  const tokenHash = hashInvitationToken(token);
  const expiresAt = new Date(now.getTime() + data.expiresInDays * DAY_MS);

  const created = await db.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({
      where: { id: actorUserId },
      select: { id: true, instanceRole: true, status: true, deletedAt: true },
    });
    if (
      !actor ||
      actor.deletedAt !== null ||
      actor.status !== "active" ||
      actor.instanceRole !== "admin"
    ) {
      throw new ForbiddenError(ADMIN_FORBIDDEN_MESSAGE);
    }

    const existingUser = await tx.user.findUnique({
      where: { email: data.email },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictError("Ya existe una cuenta con ese correo");
    }

    const existingPending = await tx.invitation.findFirst({
      where: {
        email: data.email,
        acceptedAt: null,
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
    if (existingPending) {
      throw new ConflictError("Ya existe una invitación pendiente para ese correo");
    }

    const row = await tx.invitation.create({
      data: {
        email: data.email,
        tokenHash,
        invitedById: actor.id,
        role: data.role,
        expiresAt,
      },
      select: {
        id: true,
        email: true,
        role: true,
        expiresAt: true,
        acceptedAt: true,
        createdAt: true,
        invitedBy: { select: { id: true, displayName: true, email: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "auth.invitation.created",
        entityType: "Invitation",
        entityId: row.id,
        ip: ctx.ip,
        metadata: {
          role: row.role,
          expiresAt: row.expiresAt.toISOString(),
        },
      },
    });

    return toInvitationSummary(row, now);
  });

  log.info("auth.invitation.created", {
    actorUserId,
    invitationId: created.id,
    role: created.role,
  });
  return { invitation: created, token };
}

/** Lista las invitaciones más recientes sin seleccionar ni exponer `tokenHash`. */
export async function listInvitations(
  db: PrismaClient,
  now = new Date(),
): Promise<InvitationSummary[]> {
  const rows = await db.invitation.findMany({
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    select: {
      id: true,
      email: true,
      role: true,
      expiresAt: true,
      acceptedAt: true,
      createdAt: true,
      invitedBy: { select: { id: true, displayName: true, email: true } },
    },
  });
  return rows.map((row) => toInvitationSummary(row, now));
}

/**
 * Revoca (borra) una invitación pendiente (`acceptedAt IS NULL`).
 * Devuelve 404 genérico si el id no es UUID, no existe o ya fue aceptada.
 */
export async function revokeInvitation(
  db: PrismaClient,
  actorUserId: string,
  invitationId: string,
  ctx: { ip: string | null },
  log: Logger = defaultLogger,
): Promise<{ revokedId: string }> {
  if (!isUuid(invitationId)) {
    throw new NotFoundError(INVITATION_NOT_FOUND_MESSAGE);
  }

  await db.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({
      where: { id: actorUserId },
      select: { id: true, instanceRole: true, status: true, deletedAt: true },
    });
    if (
      !actor ||
      actor.deletedAt !== null ||
      actor.status !== "active" ||
      actor.instanceRole !== "admin"
    ) {
      throw new ForbiddenError(ADMIN_FORBIDDEN_MESSAGE);
    }

    const deleted = await tx.invitation.deleteMany({
      where: { id: invitationId, acceptedAt: null },
    });
    if (deleted.count !== 1) {
      throw new NotFoundError(INVITATION_NOT_FOUND_MESSAGE);
    }

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "auth.invitation.revoked",
        entityType: "Invitation",
        entityId: invitationId,
        ip: ctx.ip,
        metadata: {},
      },
    });
  });

  log.info("auth.invitation.revoked", { actorUserId, invitationId });
  return { revokedId: invitationId };
}
