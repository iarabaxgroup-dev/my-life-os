// Solo servidor. F1-13: subida y descarga segura de archivos (D-022, D-028).
import { createHash, randomUUID } from "node:crypto";
import type { FileKind, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { NotFoundError, PayloadTooLargeError, ValidationError } from "@/core/errors";
import { logger as defaultLogger, type Logger } from "@/core/logger";
import { requireSpaceAccess } from "@/server/auth/access";
import { isUuid } from "@/server/auth/ids";
import { FILE_UPLOAD_MAX_BYTES } from "@/server/http/body-limits";
import { detectMimeByMagicBytes, isImageMime, type AllowedMimeType } from "./detect";
import { sanitizeImageBuffer, SHARP_LIMIT_INPUT_PIXELS } from "./image";
import { validateStorageKey, type FileStorageBackend } from "./storage";

export const FILE_KINDS = ["background", "attachment", "document", "image"] as const;

export const uploadFieldsSchema = z.strictObject({
  spaceId: z.string({ error: "El espacio es obligatorio" }).refine(isUuid, "Espacio no válido"),
  kind: z.enum(FILE_KINDS, { error: "Tipo de archivo no válido" }).default("attachment"),
});

export interface UploadedFileMetadata {
  id: string;
  spaceId: string;
  originalName: string;
  mimeType: AllowedMimeType;
  sizeBytes: number;
  sha256: string;
  kind: FileKind;
  createdAt: string;
}

export interface DownloadedFile {
  id: string;
  spaceId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  contentDisposition: string;
  data: Buffer;
}

export interface UploadFileInput {
  spaceId: string;
  kind?: FileKind;
  originalName: string;
  data: Buffer;
}

export interface UploadFileOptions {
  ip: string | null;
  maxBytes?: number;
  limitInputPixels?: number;
}

/**
 * Sanea el nombre original: elimina rutas (`/` y `\`), controles Unicode y recorta a 255 chars.
 */
export function sanitizeOriginalName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const clean = base
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/["<>:|?*]/g, "_")
    .trim();
  if (!clean || clean === "." || clean === "..") return "archivo";
  return clean.slice(0, 255);
}

/**
 * Construye un `Content-Disposition: attachment` seguro (sin inyección de cabeceras ni inline SVG/HTML).
 */
export function safeContentDisposition(originalName: string): string {
  const clean = sanitizeOriginalName(originalName);
  const asciiFallback = clean.replace(/[^\x20-\x7E]/g, "_").replace(/["\\;]/g, "_") || "archivo";
  const encoded = encodeURIComponent(clean).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

/**
 * Sube un archivo a un Space con verificación real por magic bytes, `sharp` (D-028),
 * almacenamiento fuera de `public/` y registro en `FileObject` + `AuditLog`.
 */
export async function uploadFile(
  db: PrismaClient,
  storage: FileStorageBackend,
  ctx: { userId: string },
  input: UploadFileInput,
  options: UploadFileOptions,
  log: Logger = defaultLogger,
): Promise<UploadedFileMetadata> {
  const maxBytes = options.maxBytes ?? FILE_UPLOAD_MAX_BYTES;
  const limitInputPixels = options.limitInputPixels ?? SHARP_LIMIT_INPUT_PIXELS;

  const parsedFields = uploadFieldsSchema.safeParse({
    spaceId: input.spaceId,
    kind: input.kind ?? "attachment",
  });
  if (!parsedFields.success) {
    throw ValidationError.fromZod(parsedFields.error.issues, "Datos de subida no válidos");
  }
  const { spaceId, kind } = parsedFields.data;

  // Autorización de escritura en el Space antes de procesar el archivo (D-022: ajeno → 404, viewer → 403).
  await requireSpaceAccess(db, { userId: ctx.userId }, spaceId, "write");

  if (input.data.length === 0) {
    throw new ValidationError("El archivo está vacío");
  }
  if (input.data.length > maxBytes) {
    throw new PayloadTooLargeError("El archivo supera el tamaño máximo permitido");
  }

  const detectedMime = detectMimeByMagicBytes(input.data);
  if (!detectedMime) {
    throw new ValidationError("Tipo de archivo no permitido");
  }
  if ((kind === "image" || kind === "background") && !isImageMime(detectedMime)) {
    throw new ValidationError("Este campo solo admite imágenes PNG, JPEG, WebP o GIF");
  }

  const finalBuffer = isImageMime(detectedMime)
    ? await sanitizeImageBuffer(input.data, detectedMime, limitInputPixels)
    : input.data;

  if (finalBuffer.length > maxBytes) {
    throw new PayloadTooLargeError("El archivo procesado supera el tamaño máximo permitido");
  }

  const sha256 = createHash("sha256").update(finalBuffer).digest("hex");
  const originalName = sanitizeOriginalName(input.originalName);
  const fileId = randomUUID();
  const storageKey = validateStorageKey(`${spaceId}/${fileId}`);

  await storage.put(storageKey, finalBuffer);

  try {
    const row = await db.$transaction(async (tx) => {
      await requireSpaceAccess(tx, { userId: ctx.userId }, spaceId, "write");
      const created = await tx.fileObject.create({
        data: {
          id: fileId,
          spaceId,
          uploaderId: ctx.userId,
          storageKey,
          originalName,
          mimeType: detectedMime,
          sizeBytes: BigInt(finalBuffer.length),
          sha256,
          kind,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: ctx.userId,
          spaceId,
          action: "file.uploaded",
          entityType: "FileObject",
          entityId: created.id,
          ip: options.ip,
          metadata: {
            kind: created.kind,
            mimeType: created.mimeType,
            sizeBytes: finalBuffer.length,
          },
        },
      });
      return created;
    });

    log.info("file.uploaded", {
      userId: ctx.userId,
      spaceId,
      fileId: row.id,
      mimeType: detectedMime,
      sizeBytes: finalBuffer.length,
    });

    return {
      id: row.id,
      spaceId: row.spaceId,
      originalName: row.originalName,
      mimeType: detectedMime,
      sizeBytes: Number(row.sizeBytes),
      sha256: row.sha256,
      kind: row.kind,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (err) {
    await storage.delete(storageKey).catch(() => {});
    throw err;
  }
}

/**
 * Descarga un archivo tras verificar sesión y pertenencia al Space (D-022: ajeno → 404).
 */
export async function downloadFile(
  db: PrismaClient,
  storage: FileStorageBackend,
  ctx: { userId: string },
  fileId: string,
): Promise<DownloadedFile> {
  if (!isUuid(fileId)) throw new NotFoundError();

  const row = await db.fileObject.findFirst({
    where: { id: fileId, deletedAt: null },
    select: {
      id: true,
      spaceId: true,
      storageKey: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      sha256: true,
    },
  });
  if (!row) throw new NotFoundError();

  // D-022: comprobar membresía en el Space; un admin sin membresía también recibe 404.
  await requireSpaceAccess(db, { userId: ctx.userId }, row.spaceId, "read");

  // Nunca servir SVG ni HTML aunque existiera un registro manipulado en BD.
  if (row.mimeType === "image/svg+xml" || row.mimeType === "text/html") {
    throw new NotFoundError();
  }

  validateStorageKey(row.storageKey);
  let data: Buffer;
  try {
    data = await storage.get(row.storageKey);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") throw new NotFoundError();
    throw err;
  }

  return {
    id: row.id,
    spaceId: row.spaceId,
    originalName: row.originalName,
    mimeType: row.mimeType,
    sizeBytes: data.length,
    sha256: row.sha256,
    contentDisposition: safeContentDisposition(row.originalName),
    data,
  };
}
