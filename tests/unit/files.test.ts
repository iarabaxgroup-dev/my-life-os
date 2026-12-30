import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import {
  detectMimeByMagicBytes,
  LocalFileStorage,
  safeContentDisposition,
  sanitizeImageBuffer,
  sanitizeOriginalName,
  validateStorageKey,
} from "@/core/files";
import {
  edgeDecision,
  isFileDetailApiPath,
  isPrivateApiPath,
  PRIVATE_API,
} from "@/server/auth/route-policy";
import { enforceBodyDeadline, ROUTE_BODY_POLICIES } from "@/server/http/body-deadline";
import {
  DEFAULT_BODY_LIMIT,
  FILE_UPLOAD_BODY_LIMIT,
  FILE_UPLOAD_TIMEOUT_MS,
} from "@/server/http/body-limits";
import {
  evaluateMultipartApiMutation,
  isGuardedApiMutation,
  isMultipartApiMutation,
} from "@/server/http/mutation-guard";

const VALID_SPACE = "0193b5a0-1234-7abc-8def-0123456789ab";
const VALID_FILE = "0193b5a0-5678-7abc-8def-0123456789cd";
const VALID_SESSION = "a".repeat(43);

let tempDir: string;

beforeAll(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), "mylifeos-files-unit-"));
});

afterAll(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

describe("F1-13 — storageKey, detección por magic bytes, sharp D-028 y rutas", () => {
  it("valida storageKey estrictamente y bloquea path traversal", () => {
    const storage = new LocalFileStorage(tempDir);
    const validKey = `${VALID_SPACE}/${VALID_FILE}`;
    expect(validateStorageKey(validKey)).toBe(validKey);
    expect(storage.resolvePath(validKey)).toBe(
      path.resolve(tempDir, "uploads", VALID_SPACE, VALID_FILE),
    );

    const badKeys = [
      `../${VALID_FILE}`,
      `${VALID_SPACE}/../${VALID_FILE}`,
      `/${VALID_SPACE}/${VALID_FILE}`,
      `${VALID_SPACE}\\${VALID_FILE}`,
      `${VALID_SPACE}/${VALID_FILE}.png`,
      `${VALID_SPACE}/${VALID_FILE}/extra`,
      `${VALID_SPACE}/not-a-uuid`,
      `${VALID_SPACE}/${VALID_FILE}\u0000`,
    ];
    for (const k of badKeys) {
      expect(() => validateStorageKey(k)).toThrow(ValidationError);
      expect(() => storage.resolvePath(k)).toThrow(ValidationError);
    }
  });

  it("detecta tipos permitidos por magic bytes y rechaza SVG, HTML, XML y binarios", async () => {
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toBuffer();
    const jpg = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .jpeg()
      .toBuffer();
    const webp = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .webp()
      .toBuffer();
    const gif = Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00;", "binary");
    const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF", "utf8");
    const txt = Buffer.from("Nota de texto plano en UTF-8 con acentos: áéíóú\n", "utf8");

    expect(detectMimeByMagicBytes(png)).toBe("image/png");
    expect(detectMimeByMagicBytes(jpg)).toBe("image/jpeg");
    expect(detectMimeByMagicBytes(webp)).toBe("image/webp");
    expect(detectMimeByMagicBytes(gif)).toBe("image/gif");
    expect(detectMimeByMagicBytes(pdf)).toBe("application/pdf");
    expect(detectMimeByMagicBytes(txt)).toBe("text/plain");

    // SVG, HTML, XML, binarios y vacíos nunca se admiten.
    expect(detectMimeByMagicBytes(Buffer.alloc(0))).toBeNull();
    expect(
      detectMimeByMagicBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')),
    ).toBeNull();
    expect(detectMimeByMagicBytes(Buffer.from('<?xml version="1.0"?><svg></svg>'))).toBeNull();
    expect(
      detectMimeByMagicBytes(Buffer.from("<!DOCTYPE html><html><body>x</body></html>")),
    ).toBeNull();
    expect(detectMimeByMagicBytes(Buffer.from("<script>alert(1)</script>"))).toBeNull();
    expect(detectMimeByMagicBytes(Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]))).toBeNull();
  });

  it("sharp aplica limitInputPixels (D-028), rechaza imágenes corruptas y recodifica PNG válido", async () => {
    const validPng = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 80, g: 120, b: 200 } },
    })
      .png()
      .toBuffer();

    const sanitized = await sanitizeImageBuffer(validPng, "image/png");
    expect(detectMimeByMagicBytes(sanitized)).toBe("image/png");

    // 32x32 = 1024 píxeles > límite de prueba de 100 píxeles → ValidationError.
    await expect(sanitizeImageBuffer(validPng, "image/png", 100)).rejects.toBeInstanceOf(
      ValidationError,
    );

    // Cabecera PNG falsa pero cuerpo corrupto → ValidationError.
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    await expect(sanitizeImageBuffer(fakePng, "image/png")).rejects.toBeInstanceOf(ValidationError);
  });

  it("sanea nombres originales y genera Content-Disposition attachment seguro", () => {
    expect(sanitizeOriginalName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeOriginalName('foto\r\n"evil".png')).toBe("foto_evil_.png");
    expect(sanitizeOriginalName("..")).toBe("archivo");

    const cd = safeContentDisposition('informe "2026"\r\n.pdf');
    expect(cd).toMatch(/^attachment; filename="informe _2026_.pdf"; filename\*=UTF-8''/);
    expect(cd).not.toContain("\r");
    expect(cd).not.toContain("\n");
  });

  it("registra /api/v1/files y /api/v1/files/:id en PRIVATE_API, multipart guard y ROUTE_BODY_POLICIES", () => {
    const detail = `/api/v1/files/${VALID_FILE}`;
    expect(PRIVATE_API.has("/api/v1/files")).toBe(true);
    expect(isPrivateApiPath("/api/v1/files")).toBe(true);
    expect(isPrivateApiPath(detail)).toBe(true);
    expect(isFileDetailApiPath(detail)).toBe(true);
    expect(isFileDetailApiPath("/api/v1/files/a/b")).toBe(false);
    expect(isFileDetailApiPath("/api/v1/files/..")).toBe(false);

    expect(edgeDecision("/api/v1/files", null)).toEqual({ kind: "deny", surface: "api" });
    expect(edgeDecision(detail, VALID_SESSION)).toEqual({ kind: "api", pathname: detail });

    expect(isGuardedApiMutation("/api/v1/files", "POST")).toBe(false);
    expect(isMultipartApiMutation("/api/v1/files", "POST")).toBe(true);
    expect(isMultipartApiMutation("/api/v1/files", "GET")).toBe(false);

    const appUrl = "http://127.0.0.1:3000";
    const okHeaders = new Headers({
      origin: appUrl,
      host: "127.0.0.1:3000",
      "x-requested-with": "myos",
      "content-type": "multipart/form-data; boundary=----abc",
    });
    expect(evaluateMultipartApiMutation(okHeaders, appUrl)).toEqual({ ok: true });

    const jsonHeaders = new Headers({
      origin: appUrl,
      host: "127.0.0.1:3000",
      "x-requested-with": "myos",
      "content-type": "application/json",
    });
    expect(evaluateMultipartApiMutation(jsonHeaders, appUrl)).toMatchObject({
      ok: false,
      status: 415,
    });

    const badOrigin = new Headers({
      origin: "http://evil.test",
      host: "127.0.0.1:3000",
      "x-requested-with": "myos",
      "content-type": "multipart/form-data; boundary=----abc",
    });
    expect(evaluateMultipartApiMutation(badOrigin, appUrl)).toMatchObject({
      ok: false,
      status: 403,
    });

    expect(ROUTE_BODY_POLICIES.some((p) => p.match("/api/v1/files", "POST"))).toBe(true);
  });

  it("OBS-1 / CR63-8: POST /api/v1/files admite un cuerpo grande y lento dentro de límite y rechaza con 413 el exceso", async () => {
    const server = http.createServer((req, res) => {
      if (
        enforceBodyDeadline(req, res, {
          timeoutMs: 120, // plazo global muy corto: solo /api/v1/files (60 s) debe aguantar 250 ms
          defaultLimit: DEFAULT_BODY_LIMIT,
        })
      ) {
        return;
      }
      let total = 0;
      req.on("data", (chunk: Buffer) => {
        total += chunk.length;
      });
      req.on("end", () => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ received: total }));
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as { port: number };

    try {
      // 1) Archivo > 1 MB (DEFAULT_BODY_LIMIT) enviado lento (> 120 ms) a POST /api/v1/files → 200 (ni 408 ni 413)
      const largePayload = Buffer.alloc(DEFAULT_BODY_LIMIT + 128 * 1024, 0x41);
      const okRes = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.request(
          {
            hostname: "127.0.0.1",
            port: addr.port,
            path: "/api/v1/files",
            method: "POST",
            headers: {
              "content-type": "multipart/form-data; boundary=test",
              "content-length": String(largePayload.length),
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (c: Buffer) => chunks.push(c));
            res.on("end", () =>
              resolve({
                status: res.statusCode ?? 0,
                body: Buffer.concat(chunks).toString("utf8"),
              }),
            );
          },
        );
        req.on("error", reject);
        const half = Math.floor(largePayload.length / 2);
        req.write(largePayload.subarray(0, half));
        setTimeout(() => {
          req.end(largePayload.subarray(half));
        }, 250);
      });
      expect(okRes.status).toBe(200);
      expect(JSON.parse(okRes.body).received).toBe(largePayload.length);
      expect(FILE_UPLOAD_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);

      // 2) Por encima de FILE_UPLOAD_BODY_LIMIT → 413 PAYLOAD_TOO_LARGE
      const tooBigRes = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.request(
          {
            hostname: "127.0.0.1",
            port: addr.port,
            path: "/api/v1/files",
            method: "POST",
            headers: {
              "content-type": "multipart/form-data; boundary=test",
              "content-length": String(FILE_UPLOAD_BODY_LIMIT + 1),
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (c: Buffer) => chunks.push(c));
            res.on("end", () =>
              resolve({
                status: res.statusCode ?? 0,
                body: Buffer.concat(chunks).toString("utf8"),
              }),
            );
          },
        );
        req.on("error", reject);
        req.end();
      });
      expect(tooBigRes.status).toBe(413);
      expect(JSON.parse(tooBigRes.body).error.code).toBe("PAYLOAD_TOO_LARGE");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
