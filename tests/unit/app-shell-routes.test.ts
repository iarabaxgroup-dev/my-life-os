import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  POST_LOGIN_PATH,
  SHELL_CACHE_CONTROL,
  SHELL_PAGES,
  edgeDecision,
} from "@/server/auth/route-policy";
import { middleware } from "@/middleware";
import { isCurrent, MORE_LINKS, PRIMARY_NAV } from "@/ui/shell/nav-items";

// F1-11 (D-037). Requisitos 2, 3, 4, 5 y 6 de CR en el borde (Edge). Token sintético.
const APP = "http://127.0.0.1:3100";
const TOKEN = "b".repeat(43);
const ROUTES = [
  "/inicio",
  "/finanzas",
  "/escritorios",
  "/segundo-cerebro",
  "/mas",
  "/favoritos",
  "/configuracion",
  "/organizacion",
];

beforeEach(() => {
  vi.stubEnv("APP_URL", APP);
  vi.stubEnv("NODE_ENV", "production");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

function req(
  path: string,
  init: { cookie?: string; method?: string; headers?: Record<string, string> } = {},
) {
  const headers = new Headers(init.headers);
  headers.set("host", "127.0.0.1:3100");
  if (init.cookie) headers.set("cookie", init.cookie);
  return new NextRequest(new URL(path, APP), { method: init.method ?? "GET", headers });
}

function nonceOf(csp: string | null): string | undefined {
  return /'nonce-([^']+)'/.exec(csp ?? "")?.[1];
}

describe("rutas del app shell (F1-11)", () => {
  it("son exactamente siete, privadas y fuera de la lista pública", () => {
    expect([...SHELL_PAGES]).toEqual(ROUTES);
    for (const path of ROUTES) {
      expect(edgeDecision(path, null)).toEqual({ kind: "deny", surface: "page" });
      expect(edgeDecision(`${path}/`, "")).toEqual({ kind: "deny", surface: "page" });
      expect(edgeDecision(path, "no-es-token")).toEqual({ kind: "deny", surface: "page" });
      expect(edgeDecision(path, TOKEN)).toEqual({ kind: "shell", pathname: path });
    }
  });

  it("las variantes de ruta no son públicas ni alias del shell", () => {
    const variants = [
      "/Inicio",
      "/INICIO",
      "/%69nicio",
      "/inicio%2F",
      "/inicio%2f..",
      "/inici%6f",
      "/_next/inicio",
      "/favicon.ico/inicio",
      "/inicio/extra",
      "/inicio;x",
      "/MAS",
      "/m%C3%A1s",
    ];
    for (const path of variants) {
      const noCookie = edgeDecision(path, null).kind;
      // `/_next/...` y `favicon.ico` ya eran `next` en F1-05: no hay página del shell ahí
      // y el layout vuelve a pedir `readSession`. El resto es privado.
      if (path.startsWith("/_next/")) expect(noCookie).toBe("next");
      else expect(noCookie).toBe("deny");
      expect(edgeDecision(path, TOKEN).kind).not.toBe("shell");
    }
  });

  it("sin cookie redirige a /login sin next ni returnTo, también con parámetros externos", () => {
    for (const path of ROUTES) {
      for (const query of [
        "",
        "?next=https://evil.example",
        "?returnTo=//evil.example",
        "?spaceId=x",
      ]) {
        const res = middleware(req(`${path}${query}`));
        expect(res.status).toBe(303);
        const location = new URL(res.headers.get("location") ?? "");
        expect(location.pathname).toBe("/login");
        expect(location.search).toBe("");
        expect(location.port).toBe("3100");
        expect(location.hostname).not.toContain("evil");
      }
    }
  });

  it("con forma de token pasa a la página con private, no-store y nonce nuevo por respuesta", () => {
    for (const path of ROUTES) {
      const a = middleware(req(path, { cookie: `mlos_session=${TOKEN}` }));
      const b = middleware(req(path, { cookie: `mlos_session=${TOKEN}` }));
      expect(a.headers.get("x-middleware-rewrite")).toBeNull();
      expect(a.headers.get("x-middleware-next")).toBe("1");
      expect(a.headers.get("cache-control")).toBe(SHELL_CACHE_CONTROL);
      expect(SHELL_CACHE_CONTROL).toBe("private, no-store");
      const nA = nonceOf(a.headers.get("content-security-policy"));
      const nB = nonceOf(b.headers.get("content-security-policy"));
      expect(nA).toBeTruthy();
      expect(nA).not.toBe(nB);
      expect(a.headers.get("content-security-policy")).not.toContain("'unsafe-inline' 'nonce");
    }
  });

  it("una variante con token va a la puerta Node (404 o login), no al shell", () => {
    const res = middleware(req("/Inicio", { cookie: `mlos_session=${TOKEN}` }));
    const rewrite = res.headers.get("x-middleware-rewrite") ?? "";
    expect(new URL(rewrite).pathname).toBe("/acceso-interno");
  });

  it("un POST de acción a una ruta del shell pasa antes por la guardia de D-036", () => {
    const forged = [
      { origin: "https://evil.example", "x-forwarded-host": "127.0.0.1:3100" },
      { origin: APP, host: "evil.example", "x-forwarded-host": "127.0.0.1:3100" },
      { "x-forwarded-host": "127.0.0.1:3100" },
      { origin: "null" },
    ];
    for (const path of ROUTES) {
      for (const extra of forged) {
        const headers: Record<string, string> = Object.fromEntries([
          ["next-action", "abc123"],
          ["content-type", "text/plain"],
          ...Object.entries(extra).filter(([k]) => k !== "host"),
        ]);
        const r = req(path, { method: "POST", cookie: `mlos_session=${TOKEN}`, headers });
        if (extra.host) r.headers.set("host", extra.host);
        const res = middleware(r);
        expect(res.status).toBe(403);
      }
    }
  });

  it("el destino tras el login es fijo", () => {
    expect(POST_LOGIN_PATH).toBe("/inicio");
  });
});

describe("navegación del shell (D-037)", () => {
  it("cinco entradas en orden y Más solo enlaza Favoritos y Configuración", () => {
    expect(PRIMARY_NAV.map((i) => i.label)).toEqual([
      "Inicio",
      "Finanzas",
      "Escritorios",
      "Segundo cerebro",
      "Más",
    ]);
    expect(PRIMARY_NAV.map((i) => i.href)).toEqual(ROUTES.slice(0, 5));
    expect(MORE_LINKS.map((i) => i.href)).toEqual([
      "/favoritos",
      "/configuracion",
      "/organizacion",
    ]);
  });

  it("aria-current solo con coincidencia exacta", () => {
    expect(isCurrent("/mas", "/mas")).toBe(true);
    expect(isCurrent("/mas/", "/mas")).toBe(true);
    expect(isCurrent("/favoritos", "/mas")).toBe(false);
    expect(isCurrent("/Mas", "/mas")).toBe(false);
    expect(isCurrent(null, "/mas")).toBe(false);
  });
});
