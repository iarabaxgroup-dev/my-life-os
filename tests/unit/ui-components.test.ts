import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button, Card, Input } from "@/ui/components";

describe("componentes base", () => {
  it("Button es type=button por defecto y aplica la variante", () => {
    const html = renderToStaticMarkup(h(Button, { variant: "danger" }, "Borrar"));
    expect(html).toContain('type="button"');
    expect(html).toContain("bg-danger");
    expect(html).toContain("focus-visible:outline");
  });
  it("Input enlaza etiqueta, ayuda y error", () => {
    const html = renderToStaticMarkup(
      h(Input, { id: "n", label: "Nombre", hint: "h", error: "e" }),
    );
    expect(html).toContain('<label class="text-sm font-medium text-fg" for="n">Nombre</label>');
    expect(html).toContain('aria-describedby="n-hint n-error"');
    expect(html).toContain('aria-invalid="true"');
  });
  it("Card es translúcida", () => {
    expect(renderToStaticMarkup(h(Card, null, "x"))).toContain("backdrop-blur");
  });
});
