import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// Criterio 13 de F1-11 (D-037): la navegación principal es un único `nav` que hace de
// sidebar desde 768 px y de barra inferior por debajo, así que basta comprobarlo en el HTML
// del servidor. En `/favoritos` y `/configuracion` ninguna de las cinco entradas lleva
// `aria-current`; la entrada activa es la de la lista de Más.
let pathname: string | null = null;
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const { ShellNav } = await import("@/ui/shell/shell-nav");
const { MoreLinks } = await import("@/ui/shell/more-links");

function currentHrefs(html: string): string[] {
  return [...html.matchAll(/<a[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => tag.includes('aria-current="page"'))
    .map((tag) => /href="([^"]+)"/.exec(tag)?.[1] ?? "");
}

afterEach(() => {
  pathname = null;
});

describe("aria-current en la navegación principal (sidebar y barra inferior)", () => {
  for (const path of ["/inicio", "/finanzas", "/escritorios", "/segundo-cerebro", "/mas"]) {
    it(`en ${path} solo la entrada ${path} lleva aria-current="page"`, () => {
      pathname = path;
      const html = renderToStaticMarkup(createElement(ShellNav));
      expect(html).toContain('aria-label="Principal"');
      expect(currentHrefs(html)).toEqual([path]);
    });
  }

  it("con barra final también marca la entrada exacta", () => {
    pathname = "/finanzas/";
    expect(currentHrefs(renderToStaticMarkup(createElement(ShellNav)))).toEqual(["/finanzas"]);
  });

  for (const path of ["/favoritos", "/configuracion"]) {
    it(`en ${path} ninguna entrada principal lo lleva y sí el enlace de Más`, () => {
      pathname = path;
      expect(currentHrefs(renderToStaticMarkup(createElement(ShellNav)))).toEqual([]);
      expect(currentHrefs(renderToStaticMarkup(createElement(MoreLinks)))).toEqual([path]);
    });
  }

  it("sin ruta o con mayúsculas distintas no marca nada", () => {
    for (const p of [null, "/Inicio", "/inicio/extra"]) {
      pathname = p;
      expect(currentHrefs(renderToStaticMarkup(createElement(ShellNav)))).toEqual([]);
    }
  });
});
