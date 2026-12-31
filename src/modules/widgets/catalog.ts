import { WIDGET_CATEGORIES, type WidgetCategory, type WidgetDefinition } from "./registry";

export const WIDGET_CATEGORY_LABELS: Readonly<Record<WidgetCategory, string>> = {
  core: "Esenciales",
  organization: "Organización",
  finance: "Finanzas",
  knowledge: "Conocimiento",
  food: "Alimentación",
  identity: "Identidad",
};

/** Normaliza texto de búsqueda: minúsculas, espacios colapsados y sin acentos. */
export function normalizeCatalogQuery(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

export function getWidgetCategoryLabel(category: WidgetCategory): string {
  switch (category) {
    case "core":
      return WIDGET_CATEGORY_LABELS.core;
    case "organization":
      return WIDGET_CATEGORY_LABELS.organization;
    case "finance":
      return WIDGET_CATEGORY_LABELS.finance;
    case "knowledge":
      return WIDGET_CATEGORY_LABELS.knowledge;
    case "food":
      return WIDGET_CATEGORY_LABELS.food;
    case "identity":
      return WIDGET_CATEGORY_LABELS.identity;
  }
}

export interface WidgetCatalogFilter {
  query?: string;
  category?: WidgetCategory | "all";
}

/** Filtra definiciones del registro por categoría y texto (nombre, descripción, tipo o categoría). */
export function filterWidgetCatalog(
  definitions: readonly WidgetDefinition<unknown>[],
  filter: WidgetCatalogFilter = {},
): WidgetDefinition<unknown>[] {
  const category = filter.category ?? "all";
  const q = normalizeCatalogQuery(filter.query ?? "");

  return definitions.filter((def) => {
    if (category !== "all" && def.category !== category) return false;
    if (!q) return true;
    const haystack = normalizeCatalogQuery(
      `${def.name} ${def.description} ${def.type} ${def.category} ${getWidgetCategoryLabel(def.category)}`,
    );
    return haystack.includes(q);
  });
}

/** Devuelve las categorías presentes en el registro respetando el orden canónico. */
export function listCatalogCategories(
  definitions: readonly WidgetDefinition<unknown>[],
): WidgetCategory[] {
  const present = new Set(definitions.map((d) => d.category));
  return WIDGET_CATEGORIES.filter((cat) => present.has(cat));
}
