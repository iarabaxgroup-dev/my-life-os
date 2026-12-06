import { PayloadTooLargeError, RequestTimeoutError, ValidationError } from "@/core/errors";

export const DEFAULT_JSON_LIMIT = 16 * 1024;

/**
 * Plazo TOTAL para recibir el cuerpo (OBS-1). Un cuerpo JSON de 16 KB llega en milisegundos:
 * 10 s sobra incluso con una red móvil mala y corta a quien se queda esperando (o gotea bytes).
 */
export const BODY_READ_TIMEOUT_MS = 10_000;

export interface ReadJsonOptions {
  /** Solo para tests; en producción vale `BODY_READ_TIMEOUT_MS`. */
  timeoutMs?: number;
}

/**
 * Lee un cuerpo JSON con tope de bytes y de tiempo ANTES de parsear (CR/QA-28-2, OBS-1):
 * `Content-Length` mayor que el tope (o no numérico) → 413 sin leer; si no hay cabecera o miente,
 * se corta el stream al superar el tope → 413. Si el cuerpo no termina de llegar en
 * `timeoutMs` → 408 y se cancela el lector. JSON roto → 400.
 */
export async function readJsonBody(
  req: Request,
  limit = DEFAULT_JSON_LIMIT,
  options: ReadJsonOptions = {},
): Promise<unknown> {
  const declared = req.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) {
    throw new PayloadTooLargeError();
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (req.body) {
    const reader = req.body.getReader();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new RequestTimeoutError()),
        options.timeoutMs ?? BODY_READ_TIMEOUT_MS,
      );
    });
    deadline.catch(() => {}); // si vence entre dos lecturas, no es un rechazo sin manejar
    try {
      for (;;) {
        const { done, value } = await Promise.race([reader.read(), deadline]);
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel().catch(() => {});
          throw new PayloadTooLargeError();
        }
        chunks.push(value);
      }
    } catch (err) {
      // Sin await: cancelar un stream colgado no debe volver a colgar el handler.
      if (err instanceof RequestTimeoutError) void reader.cancel().catch(() => {});
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  const buf = Buffer.concat(chunks);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buf)) as unknown;
  } catch {
    throw new ValidationError("El cuerpo debe ser JSON");
  }
}
