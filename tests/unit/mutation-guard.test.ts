import { describe, expect, it } from "vitest";
import { ForbiddenError, UnsupportedMediaTypeError } from "@/core/errors";
import {
  evaluateActionMutation,
  evaluateApiMutation,
  isGuardedApiMutation,
  isJsonContentType,
  usesNativeActionProtocol,
} from "@/server/http/mutation-guard";
import {
  assertActionMutation,
  assertApiMutation,
  assertSameOrigin,
} from "@/server/http/same-origin";

const APP = "http://127.0.0.1:3000";

function headers(extra: Record<string, string> = {}): Headers {
  return new Headers({
    origin: APP,
    host: "127.0.0.1:3000",
    "x-requested-with": "myos",
    "content-type": "application/json",
    ...extra,
  });
}

describe("ámbito del guardia", () => {
  it("solo las mutaciones JSON de auth que existen", () => {
    for (const path of ["/api/v1/auth/login", "/api/v1/auth/register/", "/api/v1/auth/logout"]) {
      expect(isGuardedApiMutation(path, "POST")).toBe(true);
    }
    expect(isGuardedApiMutation("/api/v1/auth/logout", "GET")).toBe(false);
    expect(isGuardedApiMutation("/api/v1/auth/logout", "HEAD")).toBe(false);
    expect(isGuardedApiMutation("/api/v1/files", "POST")).toBe(false);
    expect(isGuardedApiMutation("/login", "POST")).toBe(false);
    expect(isGuardedApiMutation("/dev/ui", "POST")).toBe(false);
  });

  it("acepta JSON con charset y rechaza otro media type", () => {
    expect(isJsonContentType("application/json")).toBe(true);
    expect(isJsonContentType("Application/JSON; charset=utf-8")).toBe(true);
    expect(isJsonContentType("application/json;charset=UTF-8")).toBe(true);
    expect(isJsonContentType("text/plain")).toBe(false);
    expect(isJsonContentType("application/x-www-form-urlencoded")).toBe(false);
    expect(isJsonContentType("multipart/form-data; boundary=a")).toBe(false);
    expect(isJsonContentType(null)).toBe(false);
    expect(isJsonContentType("application/json-patch+json")).toBe(false);
  });
});

describe("evaluateApiMutation", () => {
  it("acepta Origin, Host, X-Requested-With y JSON exactos", () => {
    expect(evaluateApiMutation(headers(), APP)).toEqual({ ok: true });
    expect(() => assertApiMutation(headers(), APP)).not.toThrow();
    expect(() => assertSameOrigin(headers(), APP)).not.toThrow();
  });

  it.each([
    ["sin Origin", { origin: "" }],
    ["Origin ajeno", { origin: "http://evil.test" }],
    ["localhost no es 127.0.0.1", { origin: "http://localhost:3000" }],
    ["otro esquema", { origin: "https://127.0.0.1:3000" }],
    ["puerto de más", { origin: "http://127.0.0.1:3000:80" }],
    ["Origin malformado", { origin: "no es una url" }],
    ["Origin null", { origin: "null" }],
    ["sin X-Requested-With", { "x-requested-with": "" }],
    ["X-Requested-With equivocado", { "x-requested-with": "XMLHttpRequest" }],
    ["Host ajeno", { host: "evil.test" }],
    ["Host sin puerto", { host: "127.0.0.1" }],
    ["Host con puerto de más", { host: "127.0.0.1:3001" }],
  ])("403 y no llega al 415: %s", (_name, extra) => {
    const value = evaluateApiMutation(headers(extra), APP);
    expect(value).toMatchObject({ ok: false, status: 403, code: "FORBIDDEN" });
    expect(() => assertApiMutation(headers(extra), APP)).toThrow(ForbiddenError);
  });

  it("Content-Type distinto de JSON es 415 solo si Origin, XRW y Host ya valen", () => {
    for (const contentType of ["text/plain", "application/x-www-form-urlencoded", ""]) {
      const value = evaluateApiMutation(headers({ "content-type": contentType }), APP);
      expect(value).toMatchObject({ ok: false, status: 415, code: "UNSUPPORTED_MEDIA_TYPE" });
    }
    expect(() => assertApiMutation(headers({ "content-type": "text/plain" }), APP)).toThrow(
      UnsupportedMediaTypeError,
    );
    const missingBoth = evaluateApiMutation(
      headers({ origin: "http://evil.test", "content-type": "text/plain" }),
      APP,
    );
    expect(missingBoth).toMatchObject({ status: 403 });
  });

  it("X-Forwarded-Host y un sello de socket no cambian el Host", () => {
    const rescued = evaluateApiMutation(
      headers({
        host: "web:3000",
        "x-forwarded-host": "127.0.0.1:3000",
        "x-forwarded-proto": "http",
        "x-myos-socket-ip": "10.0.0.8",
        "x-myos-socket-mac": "forged",
      }),
      APP,
    );
    expect(rescued).toMatchObject({ status: 403 });
    const ignored = evaluateApiMutation(
      headers({ "x-forwarded-host": "evil.test", "x-forwarded-proto": "https" }),
      APP,
    );
    expect(ignored).toEqual({ ok: true });
  });

  it("charset utf-8 sigue siendo JSON", () => {
    expect(
      evaluateApiMutation(headers({ "content-type": "application/json; charset=utf-8" }), APP),
    ).toEqual({ ok: true });
  });

  it("Next-Action no exime a la API ni convierte un text/plain en JSON", () => {
    expect(evaluateApiMutation(headers({ "next-action": "abc123" }), APP)).toEqual({ ok: true });
    expect(
      evaluateApiMutation(headers({ "next-action": "abc123", origin: "null" }), APP),
    ).toMatchObject({ status: 403 });
    expect(
      evaluateApiMutation(headers({ "next-action": "abc123", "x-requested-with": "" }), APP),
    ).toMatchObject({ status: 403 });
    expect(
      evaluateApiMutation(headers({ "next-action": "abc123", "content-type": "text/plain" }), APP),
    ).toMatchObject({ status: 415 });
  });
});

describe("evaluateActionMutation", () => {
  it("acepta Origin y Host exactos con el Content-Type nativo y sin X-Requested-With", () => {
    const h = new Headers({
      origin: APP,
      host: "127.0.0.1:3000",
      "content-type": "text/plain;charset=UTF-8",
      "next-action": "no-es-un-permiso",
    });
    expect(evaluateActionMutation(h, APP)).toEqual({ ok: true });
    expect(() => assertActionMutation(h, APP)).not.toThrow();
  });

  it.each([
    ["Origin ausente", { origin: "" }],
    ["Origin null", { origin: "null" }],
    ["Origin ajeno", { origin: "http://evil.test" }],
    ["Origin malformado", { origin: "://no" }],
    ["Host ajeno", { host: "evil.test" }],
  ])("403 antes de mutar: %s", (_name, extra) => {
    const value = evaluateActionMutation(headers(extra), APP);
    expect(value).toMatchObject({ ok: false, status: 403, code: "FORBIDDEN" });
    expect(() => assertActionMutation(headers(extra), APP)).toThrow(ForbiddenError);
  });

  it("X-Forwarded-Host y Next-Action no reparan un Host incoherente", () => {
    const value = evaluateActionMutation(
      headers({
        host: "web:3000",
        "x-forwarded-host": "127.0.0.1:3000",
        "x-forwarded-proto": "https",
        "next-action": "forjado",
      }),
      APP,
    );
    expect(value).toMatchObject({ status: 403 });
  });

  it("el protocolo nativo es un POST con id; un GET o un id vacío no lo son", () => {
    const h = new Headers({ "next-action": "abc" });
    expect(usesNativeActionProtocol("POST", h)).toBe(true);
    expect(usesNativeActionProtocol("GET", h)).toBe(false);
    expect(usesNativeActionProtocol("POST", new Headers({ "next-action": "  " }))).toBe(false);
    expect(usesNativeActionProtocol("POST", new Headers())).toBe(false);
  });
});
