import type { NextConfig } from "next";
import { baseSecurityHeaders } from "./src/core/security-headers";
import { FILE_UPLOAD_BODY_LIMIT } from "./src/server/http/body-limits";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  // CR63-1: Next clona el cuerpo en memoria para el middleware (10 MB por defecto). La capa HTTP
  // (`src/server/http/body-deadline.ts`) corta antes de 1 MB; esto es el cinturón. Si un cuerpo
  // lo superara, Next lo truncaría en silencio, por eso el tope va alineado con el de esa capa.
  // CR63-9 / F1-13: alineado con la mayor política de ROUTE_BODY_POLICIES (POST /api/v1/files);
  // el resto de rutas sigue limitado a 16 KB (JSON) o 1 MB en body-deadline.ts.
  experimental: { middlewareClientMaxBodySize: FILE_UPLOAD_BODY_LIMIT },
  // La CSP no va aquí: un valor fijo no puede llevar el nonce de cada petición
  // y, si conviviera con la del middleware, el navegador exigiría las dos.
  async headers() {
    return [{ source: "/:path*", headers: baseSecurityHeaders() }];
  },
};

export default nextConfig;
