// Solo servidor. F1-13: detección real de tipo por magic bytes (nunca Content-Type ni extensión).
// SVG, HTML, XML y ejecutables se rechazan explícitamente.

export type AllowedImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif";
export type AllowedMimeType = AllowedImageMime | "application/pdf" | "text/plain";

export function isImageMime(mime: AllowedMimeType): mime is AllowedImageMime {
  return (
    mime === "image/png" || mime === "image/jpeg" || mime === "image/webp" || mime === "image/gif"
  );
}

function startsWithBytes(buf: Buffer, sig: readonly number[], offset = 0): boolean {
  if (buf.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    // Índices acotados por sig.length y verificados arriba.
    // eslint-disable-next-line security/detect-object-injection
    if (buf[offset + i] !== sig[i]) return false;
  }
  return true;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_SIG = [0xff, 0xd8, 0xff] as const;
const RIFF_SIG = [0x52, 0x49, 0x46, 0x46] as const;
const WEBP_SIG = [0x57, 0x45, 0x42, 0x50] as const;
const GIF87_SIG = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] as const;
const GIF89_SIG = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] as const;
const PDF_SIG = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-

/** Cabeceras de marcado peligroso (SVG/HTML/XML/JS) que nunca se admiten ni como text/plain. */
const DISALLOWED_MARKUP_RE = /^\s*(?:<\?xml\b|<svg\b|<!doctype\s+html\b|<html\b|<script\b)/i;

const utf8Strict = new TextDecoder("utf-8", { fatal: true });

function isSafeUtf8PlainText(buf: Buffer): boolean {
  if (buf.length === 0) return false;
  // Rechazar NUL u otros controles binarios (salvo \t, \n, \r) antes de decodificar.
  for (let i = 0; i < buf.length; i++) {
    // eslint-disable-next-line security/detect-object-injection
    const b = buf[i]!;
    if (b === 0x00) return false;
    if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) return false;
  }
  let text: string;
  try {
    text = utf8Strict.decode(buf);
  } catch {
    return false;
  }
  const head = text.replace(/^\uFEFF/, "").slice(0, 512);
  if (DISALLOWED_MARKUP_RE.test(head)) return false;
  if (/<svg[\s>]/i.test(head)) return false;
  return true;
}

/**
 * Detecta el tipo MIME real a partir de los bytes del archivo.
 * Devuelve `null` si el tipo no está permitido (incluidos SVG, HTML, binarios y archivos vacíos).
 */
export function detectMimeByMagicBytes(buf: Buffer): AllowedMimeType | null {
  if (buf.length === 0) return null;
  if (startsWithBytes(buf, PNG_SIG)) return "image/png";
  if (startsWithBytes(buf, JPEG_SIG)) return "image/jpeg";
  if (buf.length >= 12 && startsWithBytes(buf, RIFF_SIG, 0) && startsWithBytes(buf, WEBP_SIG, 8)) {
    return "image/webp";
  }
  if (startsWithBytes(buf, GIF87_SIG) || startsWithBytes(buf, GIF89_SIG)) return "image/gif";
  if (startsWithBytes(buf, PDF_SIG)) return "application/pdf";
  if (isSafeUtf8PlainText(buf)) return "text/plain";
  return null;
}
