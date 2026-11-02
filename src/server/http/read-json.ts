import { PayloadTooLargeError, ValidationError } from "@/core/errors";

export const DEFAULT_JSON_LIMIT = 16 * 1024;

/**
 * Lee un cuerpo JSON con tope de bytes ANTES de parsear (CR/QA-28-2):
 * `Content-Length` mayor que el tope → 413 sin leer; si no hay cabecera o miente,
 * se corta el stream al superar el tope → 413. JSON roto → 400.
 */
export async function readJsonBody(req: Request, limit = DEFAULT_JSON_LIMIT): Promise<unknown> {
  const declared = req.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) {
    throw new PayloadTooLargeError();
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (req.body) {
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  }
  const buf = Buffer.concat(chunks);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buf)) as unknown;
  } catch {
    throw new ValidationError("El cuerpo debe ser JSON");
  }
}
