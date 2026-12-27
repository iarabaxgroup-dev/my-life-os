import net from "node:net";

export interface RawResult {
  /** Primera línea de la respuesta, p. ej. `HTTP/1.1 408 Request Timeout`. */
  status: string;
  headers: string;
  body: string;
  /** El servidor cerró el socket (evento `close`) antes de agotar `waitMs`. */
  closed: boolean;
  /** Instante del primer byte recibido, desde que se abrió el socket. */
  firstByteMs: number | null;
  /** Bytes del cuerpo que el cliente llegó a enviar. */
  sentBytes: number;
}

export interface RawOptions {
  port: number;
  path?: string;
  method?: string;
  headers?: Record<string, string>;
  /** Cuerpo a enviar tras las cabeceras (con `Content-Length` o `chunked` según `headers`). */
  body?: string;
  /** `chunked`: manda `chunks` trozos de `chunkSize` bytes cada `intervalMs`. */
  chunked?: { chunks: number; chunkSize: number; intervalMs?: number; terminate?: boolean };
  /** Cuánto esperar como máximo (el socket se deja abierto hasta entonces). */
  waitMs?: number;
}

/** Socket crudo: manda la petición y deja el socket abierto hasta la respuesta o `waitMs`. */
export function rawRequest(opts: RawOptions): Promise<RawResult> {
  const { port, path = "/", method = "POST", waitMs = 3000 } = opts;
  const headers: Record<string, string> = { Host: `127.0.0.1:${port}`, ...opts.headers };
  if (opts.chunked) headers["Transfer-Encoding"] = "chunked";
  const head = [
    `${method} ${path} HTTP/1.1`,
    ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
    "",
    "",
  ].join("\r\n");
  return new Promise((resolve) => {
    const t0 = Date.now();
    const socket = net.connect(port, "127.0.0.1");
    let buf = "";
    let closed = false;
    let firstByteMs: number | null = null;
    let sentBytes = 0;
    let finished = false;
    let drip: NodeJS.Timeout | undefined;
    const done = () => {
      if (finished) return;
      finished = true;
      clearInterval(drip);
      clearTimeout(limit);
      const [rawHead = "", ...rest] = buf.split("\r\n\r\n");
      const [status = "", ...headerLines] = rawHead.split("\r\n");
      socket.destroy();
      resolve({
        status,
        headers: headerLines.join("\n").toLowerCase(),
        body: rest.join("\r\n\r\n"),
        closed,
        firstByteMs,
        sentBytes,
      });
    };
    const limit = setTimeout(done, waitMs);
    socket.on("error", () => {}); // EPIPE/ECONNRESET al cortar: forma parte de la prueba
    socket.on("connect", () => {
      socket.write(head);
      if (opts.body) {
        socket.write(opts.body);
        sentBytes += Buffer.byteLength(opts.body);
      }
      if (opts.chunked) {
        const { chunks, chunkSize, intervalMs = 5 } = opts.chunked;
        let n = 0;
        const piece = "x".repeat(chunkSize);
        drip = setInterval(() => {
          if (n >= chunks || socket.destroyed) {
            clearInterval(drip);
            if (opts.chunked?.terminate && !socket.destroyed) socket.write("0\r\n\r\n");
            return;
          }
          n++;
          socket.write(`${chunkSize.toString(16)}\r\n${piece}\r\n`);
          sentBytes += chunkSize;
        }, intervalMs);
      }
    });
    socket.on("data", (d) => {
      firstByteMs ??= Date.now() - t0;
      buf += d.toString();
      // Respuesta completa en una conexión que sigue abierta (keep-alive): no hace falta esperar.
      const [rawHead = "", ...rest] = buf.split("\r\n\r\n");
      const length = /content-length: (\d+)/i.exec(rawHead)?.[1];
      if (
        length !== undefined &&
        !/connection: close/i.test(rawHead) &&
        rest.join("\r\n\r\n").length >= Number(length)
      ) {
        setTimeout(done, 20);
      }
    });
    socket.on("close", () => {
      closed = true;
      done();
    });
  });
}

/** JSON del cuerpo de una respuesta sin chunked (las del parche llevan `Content-Length`). */
export function jsonBody(result: RawResult): { error: { code: string; message: string } } {
  return JSON.parse(result.body) as { error: { code: string; message: string } };
}
