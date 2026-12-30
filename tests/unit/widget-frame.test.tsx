import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WidgetFrame, nextAppearanceVariant } from "@/ui/widgets";

describe("WidgetFrame (F2-03)", () => {
  it("renderiza en modo lectura sin toolbar de edición y oculta si hidden=true", () => {
    const visibleHtml = renderToStaticMarkup(
      createElement(
        WidgetFrame,
        { id: "w-1", title: "Reloj", size: "S", editMode: false, hidden: false },
        createElement("span", null, "12:30"),
      ),
    );
    expect(visibleHtml).toContain('data-widget-frame="w-1"');
    expect(visibleHtml).toContain('data-widget-size="S"');
    expect(visibleHtml).toContain('data-widget-edit="false"');
    expect(visibleHtml).toContain("12:30");
    expect(visibleHtml).not.toContain('role="toolbar"');
    expect(visibleHtml).not.toContain("grid-drag-handle");

    const hiddenReadHtml = renderToStaticMarkup(
      createElement(
        WidgetFrame,
        { id: "w-1", title: "Reloj", size: "S", editMode: false, hidden: true },
        createElement("span", null, "12:30"),
      ),
    );
    expect(hiddenReadHtml).toBe("");
  });

  it("en modo edición expone asa táctil, estado oculto y acciones de ocultar, apariencia, configurar, restaurar y eliminar", () => {
    const noop = () => {};
    const html = renderToStaticMarkup(
      createElement(
        WidgetFrame,
        {
          id: "w-2",
          title: "Notas",
          size: "M",
          editMode: true,
          hidden: true,
          appearance: { variant: "strong", showHeader: false },
          onToggleHidden: noop,
          onAppearanceChange: noop,
          onConfigure: noop,
          onResetConfig: noop,
          onRemove: noop,
        },
        createElement("span", null, "Contenido oculto"),
      ),
    );
    expect(html).toContain('data-widget-edit="true"');
    expect(html).toContain('data-widget-hidden="true"');
    expect(html).toContain('data-widget-variant="strong"');
    expect(html).toContain("grid-drag-handle");
    expect(html).toContain("touch-none");
    expect(html).toContain("Oculto");
    expect(html).toContain('aria-label="Mostrar Notas"');
    expect(html).toContain('aria-label="Cambiar apariencia de Notas"');
    expect(html).toContain('aria-label="Configurar Notas"');
    expect(html).toContain('aria-label="Restaurar configuración de Notas"');
    expect(html).toContain('aria-label="Eliminar Notas"');
    expect(html).not.toContain("Contenido oculto");
  });

  it("respeta showHeader=false en modo lectura y cicla variantes de apariencia", () => {
    const html = renderToStaticMarkup(
      createElement(
        WidgetFrame,
        {
          id: "w-3",
          title: "Reloj",
          size: "S",
          editMode: false,
          appearance: { variant: "solid", showHeader: false },
        },
        createElement("span", null, "Solo contenido"),
      ),
    );
    expect(html).toContain('data-widget-variant="solid"');
    expect(html).toContain("Solo contenido");
    expect(html).not.toContain("<header");

    expect(nextAppearanceVariant("default")).toBe("subtle");
    expect(nextAppearanceVariant("subtle")).toBe("strong");
    expect(nextAppearanceVariant("strong")).toBe("solid");
    expect(nextAppearanceVariant("solid")).toBe("default");
  });
});
