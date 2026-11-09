import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";

export interface PwnedStub {
  url: string;
  /** Rutas pedidas, para comprobar que no viaja la contraseña. */
  requests: string[];
  stop: () => Promise<void>;
}

/**
 * Doble local del API de prefijos. `breached` son contraseñas sintéticas de test:
 * solo se publica el sufijo SHA-1, igual que el servicio real.
 */
export async function startPwnedStub(breached: readonly string[]): Promise<PwnedStub> {
  const byPrefix = new Map<string, string[]>();
  for (const password of breached) {
    const hex = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
    const prefix = hex.slice(0, 5);
    const suffix = hex.slice(5);
    const list = byPrefix.get(prefix) ?? [];
    list.push(`${suffix}:1`);
    byPrefix.set(prefix, list);
  }
  const requests: string[] = [];
  const server: Server = createServer((req, res) => {
    const path = req.url ?? "";
    requests.push(path);
    const prefix = path.split("/").pop()?.toUpperCase() ?? "";
    const lines = [...(byPrefix.get(prefix) ?? []), "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0"];
    res.writeHead(200, { "content-type": "text/plain" });
    res.end(lines.join("\r\n"));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}/range`,
    requests,
    stop: () =>
      new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}
