import { describe, expect, it } from "vitest";
import {
  filterWidgetCatalog,
  getWidgetCategoryLabel,
  listCatalogCategories,
  listWidgetDefinitions,
  normalizeCatalogQuery,
} from "@/modules/widgets";

describe("widget catalog helpers (F2-08)", () => {
  const defs = listWidgetDefinitions();

  it("normalizeCatalogQuery ignora mayúsculas, tildes y espacios sobrantes", () => {
    expect(normalizeCatalogQuery("  Notas   Rápidas  ")).toBe("notas rapidas");
    expect(normalizeCatalogQuery("Organización")).toBe("organizacion");
  });

  it("filterWidgetCatalog busca por nombre, descripción, tipo y categoría sin tildes", () => {
    expect(filterWidgetCatalog(defs, { query: "reloj" }).map((d) => d.type)).toEqual(["clock"]);
    expect(filterWidgetCatalog(defs, { query: "rapidas" }).map((d) => d.type)).toEqual([
      "quick-notes",
    ]);
    expect(filterWidgetCatalog(defs, { query: "lanzador" }).map((d) => d.type)).toEqual([
      "quick-launcher",
    ]);
    expect(filterWidgetCatalog(defs, { query: "esenciales" })).toHaveLength(defs.length);
    expect(filterWidgetCatalog(defs, { query: "inexistente-xyz" })).toEqual([]);
  });

  it("filterWidgetCatalog respeta el filtro de categoría y listCatalogCategories devuelve categorías presentes", () => {
    expect(listCatalogCategories(defs)).toEqual(["core"]);
    expect(filterWidgetCatalog(defs, { category: "core" })).toHaveLength(defs.length);
    expect(filterWidgetCatalog(defs, { category: "finance" })).toEqual([]);
    expect(getWidgetCategoryLabel("core")).toBe("Esenciales");
    expect(getWidgetCategoryLabel("finance")).toBe("Finanzas");
  });
});
