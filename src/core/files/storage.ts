// Solo servidor. F1-13: abstracción de almacenamiento fuera de public/ (`data/uploads/<spaceId>/<uuid>`).
// Admite otro backend (S3/MinIO, etc.) en el futuro implementando `FileStorageBackend`.
import { randomBytes } from "node:crypto";
import { access, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { ValidationError } from "@/core/errors";

const STORAGE_KEY_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface FileStorageBackend {
  put(storageKey: string, data: Buffer): Promise<void>;
  get(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
}

/**
 * Valida estrictamente `storageKey` como `<spaceUuid>/<fileUuid>` (sin `..`, barras iniciales,
 * backslashes, NUL ni extensiones arbitrarias).
 */
export function validateStorageKey(storageKey: string): string {
  if (!STORAGE_KEY_RE.test(storageKey)) {
    throw new ValidationError("Clave de almacenamiento no válida");
  }
  return storageKey.toLowerCase();
}

export class LocalFileStorage implements FileStorageBackend {
  readonly baseDir: string;

  constructor(dataDir: string) {
    this.baseDir = path.resolve(dataDir, "uploads");
  }

  resolvePath(storageKey: string): string {
    const clean = validateStorageKey(storageKey);
    const [spaceId, fileId] = clean.split("/") as [string, string];
    const target = path.resolve(this.baseDir, spaceId, fileId);
    const prefix = this.baseDir.endsWith(path.sep) ? this.baseDir : `${this.baseDir}${path.sep}`;
    if (!target.startsWith(prefix)) {
      throw new ValidationError("Clave de almacenamiento fuera del directorio permitido");
    }
    return target;
  }

  async put(storageKey: string, data: Buffer): Promise<void> {
    const target = this.resolvePath(storageKey);
    const dir = path.dirname(target);
    // Rutas ya validadas por STORAGE_KEY_RE y confinadas a this.baseDir.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const tmp = `${target}.tmp-${randomBytes(8).toString("hex")}`;
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      await writeFile(tmp, data, { mode: 0o600 });
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      await rename(tmp, target);
    } catch (err) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      await unlink(tmp).catch(() => {});
      throw err;
    }
  }

  async get(storageKey: string): Promise<Buffer> {
    const target = this.resolvePath(storageKey);
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    return readFile(target);
  }

  async delete(storageKey: string): Promise<void> {
    const target = this.resolvePath(storageKey);
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      await unlink(target);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") throw err;
    }
  }

  async exists(storageKey: string): Promise<boolean> {
    const target = this.resolvePath(storageKey);
    try {
      await access(target);
      return true;
    } catch {
      return false;
    }
  }
}
