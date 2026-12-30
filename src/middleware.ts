import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, generateNonce, HSTS_VALUE, baseSecurityHeaders } from "@/core/security-headers";
import {
  ACCESS_GATE_PATH,
  NO_STORE_PUBLIC_PAGES,
  SHELL_CACHE_CONTROL,
  edgeDecision,
  normalizePath,
} from "@/server/auth/route-policy";
import { denyUnauthenticated } from "@/server/auth/route-guard";
import { sessionTokenFromRequest } from "@/server/auth/session-cookie";
import {
  evaluateActionMutation,
  evaluateApiMutation,
  evaluateMultipartApiMutation,
  isGuardedApiMutation,
  isMultipartApiMutation,
  usesNativeActionProtocol,
} from "@/server/http/mutation-guard";

/**
 * F1-05: sin cookie de forma válida, la página privada va a /login y la API privada
 * responde 401. Con forma válida, reescribe a la puerta Node. No usa Prisma.
 * F1-06: genera el nonce, borra la CSP y el path interno que haya mandado el cliente,
 * y aplica el mismo criterio CSRF que los handlers de login, registro y logout.
 */

function appIsHttps(appUrl: string | undefined): boolean {
  if (!appUrl) return false;
  try {
    return new URL(appUrl).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Copia la petición y quita lo que el cliente no puede fijar.
 * `x-mylifeos-path` no se quita en la puerta: el rewrite vuelve a entrar en este
 * middleware y esa segunda pasada tiene que conservar el path que puso la primera.
 * En el resto de rutas sí se quita, y la rama `verify` lo vuelve a escribir.
 */
function forwardRequestHeaders(incoming: Headers, pathname: string): Headers {
  const headers = new Headers(incoming);
  const drop: string[] = [];
  const keepPath = normalizePath(pathname) === ACCESS_GATE_PATH;
  headers.forEach((_, key) => {
    const name = key.toLowerCase();
    if (
      name === "content-security-policy" ||
      name === "content-security-policy-report-only" ||
      name === "x-nonce" ||
      name.startsWith("x-middleware-") ||
      (name === "x-mylifeos-path" && !keepPath)
    ) {
      drop.push(key);
    }
  });
  for (const key of drop) headers.delete(key);
  return headers;
}

function applyDocumentHeaders(headers: Headers, csp: string, https: boolean): void {
  headers.set("Content-Security-Policy", csp);
  for (const header of baseSecurityHeaders()) headers.set(header.key, header.value);
  if (https) headers.set("Strict-Transport-Security", HSTS_VALUE);
}

function mutationRejected(
  verdict: { status: number; code: string; message: string },
  csp: string,
  https: boolean,
): NextResponse {
  const res = NextResponse.json(
    { error: { code: verdict.code, message: verdict.message } },
    { status: verdict.status },
  );
  res.headers.set("Cache-Control", "no-store");
  applyDocumentHeaders(res.headers, csp, https);
  return res;
}

export function middleware(req: NextRequest) {
  const nonce = generateNonce();
  const isDev = process.env.NODE_ENV !== "production";
  const csp = buildCsp(isDev, nonce);
  const https = appIsHttps(process.env.APP_URL);
  const requestHeaders = forwardRequestHeaders(req.headers, req.nextUrl.pathname);
  // Next lee el nonce de esta CSP de la petición y lo pone en sus scripts.
  // El valor lo acabamos de generar: el de la petición entrante ya no está.
  requestHeaders.set("content-security-policy", csp);

  const appUrl = process.env.APP_URL ?? "";
  if (isGuardedApiMutation(req.nextUrl.pathname, req.method)) {
    // Next-Action no exime a la API: el contrato JSON se evalúa igual.
    const verdict = evaluateApiMutation(requestHeaders, appUrl);
    if (!verdict.ok) return mutationRejected(verdict, csp, https);
  } else if (isMultipartApiMutation(req.nextUrl.pathname, req.method)) {
    const verdict = evaluateMultipartApiMutation(requestHeaders, appUrl);
    if (!verdict.ok) return mutationRejected(verdict, csp, https);
  } else if (usesNativeActionProtocol(req.method, requestHeaders)) {
    // Protocolo nativo (text/plain). Origin y Host se comprueban antes de la acción.
    // El id de Next-Action no se acepta como prueba.
    const verdict = evaluateActionMutation(requestHeaders, appUrl);
    if (!verdict.ok) return mutationRejected(verdict, csp, https);
  }

  const decision = edgeDecision(req.nextUrl.pathname, sessionTokenFromRequest(req));
  if (decision.kind === "deny") {
    const res = denyUnauthenticated(req, decision.surface);
    applyDocumentHeaders(res.headers, csp, https);
    return res;
  }

  if (decision.kind === "api") {
    // F1-12: el handler comprueba la sesión con readSession. Respuesta personal: no-store.
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Cache-Control", "no-store");
    applyDocumentHeaders(res.headers, csp, https);
    return res;
  }

  if (decision.kind === "verify") {
    requestHeaders.set("x-mylifeos-path", decision.pathname);
    const url = req.nextUrl.clone();
    url.pathname = ACCESS_GATE_PATH;
    url.search = "";
    const res = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    applyDocumentHeaders(res.headers, csp, https);
    return res;
  }

  if (decision.kind === "shell") {
    // F1-11: la página del shell lleva el nombre de la cuenta y un nonce por respuesta.
    // Nunca se sirve como HTML compartido. La sesión la comprueba el layout con readSession.
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Cache-Control", SHELL_CACHE_CONTROL);
    applyDocumentHeaders(res.headers, csp, https);
    return res;
  }

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  if (NO_STORE_PUBLIC_PAGES.has(normalizePath(req.nextUrl.pathname))) {
    res.headers.set("Cache-Control", "no-store");
  }
  applyDocumentHeaders(res.headers, csp, https);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
