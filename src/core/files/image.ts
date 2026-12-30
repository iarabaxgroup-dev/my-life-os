// Solo servidor. F1-13 / D-028: validación y saneamiento de imágenes con sharp y limitInputPixels (40 MP).
import sharp from "sharp";
import { ValidationError } from "@/core/errors";
import type { AllowedImageMime } from "./detect";

/** D-028: límite de píxeles de entrada para evitar bombas de descompresión (40 MP). */
export const SHARP_LIMIT_INPUT_PIXELS = 40_000_000;

const EXPECTED_FORMAT: Record<AllowedImageMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpeg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/**
 * Valida la imagen con `sharp` aplicando `limitInputPixels` (D-028) y la recodifica
 * para eliminar metadatos EXIF/GPS y cualquier carga políglota al final del archivo.
 */
export async function sanitizeImageBuffer(
  input: Buffer,
  expectedMime: AllowedImageMime,
  limitInputPixels = SHARP_LIMIT_INPUT_PIXELS,
): Promise<Buffer> {
  try {
    const pipeline = sharp(input, {
      limitInputPixels,
      failOn: "error",
      animated: expectedMime === "image/gif",
    });
    const meta = await pipeline.metadata();
    // expectedMime es un union cerrado de 4 literales.
    // eslint-disable-next-line security/detect-object-injection
    const expectedFormat = EXPECTED_FORMAT[expectedMime];
    if (!meta.format || meta.format !== expectedFormat || !meta.width || !meta.height) {
      throw new ValidationError("La imagen no es válida o está dañada");
    }
    if (meta.width * meta.height > limitInputPixels) {
      throw new ValidationError("La imagen supera el límite de píxeles permitido");
    }

    const rotated = pipeline.rotate();
    if (expectedMime === "image/png") return await rotated.png().toBuffer();
    if (expectedMime === "image/jpeg") return await rotated.jpeg({ quality: 90 }).toBuffer();
    if (expectedMime === "image/webp") return await rotated.webp({ quality: 90 }).toBuffer();
    return await rotated.gif().toBuffer();
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError("La imagen no es válida o supera el límite de píxeles permitido");
  }
}
