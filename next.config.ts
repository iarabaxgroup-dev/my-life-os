import type { NextConfig } from "next";
import { baseSecurityHeaders } from "./src/core/security-headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  // La CSP no va aquí: un valor fijo no puede llevar el nonce de cada petición
  // y, si conviviera con la del middleware, el navegador exigiría las dos.
  async headers() {
    return [{ source: "/:path*", headers: baseSecurityHeaders() }];
  },
};

export default nextConfig;
