"use client";

import { useEffect, useMemo, useState } from "react";
import type { DesktopDto } from "@/modules/desktops";
import {
  DEFAULT_WIDGET_APPEARANCE,
  filterWidgetCatalog,
  getDefaultWidgetConfig,
  getWidgetCategoryLabel,
  listCatalogCategories,
  listWidgetDefinitions,
  resolveWidgetDimensions,
  type WidgetCategory,
  type WidgetDefinition,
  type WidgetInstanceDto,
  type WidgetSize,
} from "@/modules/widgets";
import { Button } from "@/ui/components";
import { WidgetFrame } from "@/ui/widgets";
import { WidgetBody } from "./widget-body";

export interface WidgetCatalogAddedResult {
  targetDesktopId: string;
  widget: WidgetInstanceDto;
  layoutVersion: number;
}

export interface WidgetCatalogDialogProps {
  desktops: readonly DesktopDto[];
  activeDesktopId: string;
  overPhoto?: boolean;
  onClose: () => void;
  onAdded: (result: WidgetCatalogAddedResult) => void;
}

const MUTATION_HEADERS: HeadersInit = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

/**
 * Catálogo accesible "Añadir widget" (F2-08) con búsqueda, filtro por categoría,
 * vista previa real del widget (WidgetFrame + WidgetBody, respetando D-039) y
 * selección de tamaño permitido y escritorio de destino.
 */
export function WidgetCatalogDialog({
  desktops,
  activeDesktopId,
  overPhoto = false,
  onClose,
  onAdded,
}: WidgetCatalogDialogProps) {
  const allDefinitions = useMemo(() => listWidgetDefinitions(), []);
  const categories = useMemo(() => listCatalogCategories(allDefinitions), [allDefinitions]);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<WidgetCategory | "all">("all");
  const filtered = useMemo(
    () => filterWidgetCatalog(allDefinitions, { query, category }),
    [allDefinitions, query, category],
  );

  const [selectedType, setSelectedType] = useState<string>(allDefinitions[0]?.type ?? "");
  const selectedDef: WidgetDefinition<unknown> | undefined = useMemo(
    () => filtered.find((d) => d.type === selectedType) ?? filtered[0],
    [filtered, selectedType],
  );

  const [selectedSize, setSelectedSize] = useState<WidgetSize>(selectedDef?.defaultSize ?? "M");
  const [targetDesktopId, setTargetDesktopId] = useState<string>(
    desktops.some((d) => d.id === activeDesktopId) ? activeDesktopId : (desktops[0]?.id ?? ""),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedDef && !selectedDef.allowedSizes.includes(selectedSize)) {
      setSelectedSize(selectedDef.defaultSize);
    }
  }, [selectedDef, selectedSize]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const previewWidget = useMemo<WidgetInstanceDto | null>(() => {
    if (!selectedDef) return null;
    const validSize = selectedDef.allowedSizes.includes(selectedSize)
      ? selectedSize
      : selectedDef.defaultSize;
    const dims = resolveWidgetDimensions(selectedDef.type, validSize, "lg");
    const box = { x: 0, y: 0, w: dims.w, h: dims.h };
    return {
      id: `catalog-preview-${selectedDef.type}`,
      desktopId: activeDesktopId,
      type: selectedDef.type,
      size: validSize,
      layouts: { lg: box, md: box, sm: box },
      config: getDefaultWidgetConfig(selectedDef.type),
      appearance: { ...DEFAULT_WIDGET_APPEARANCE },
      hidden: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
  }, [selectedDef, selectedSize, activeDesktopId]);

  const previewDims = useMemo(() => {
    if (!selectedDef) return null;
    const validSize = selectedDef.allowedSizes.includes(selectedSize)
      ? selectedSize
      : selectedDef.defaultSize;
    return resolveWidgetDimensions(selectedDef.type, validSize, "lg");
  }, [selectedDef, selectedSize]);

  const targetDesktop = desktops.find((d) => d.id === targetDesktopId) ?? desktops[0];

  async function handleAdd() {
    if (!selectedDef || !targetDesktop) return;
    setSubmitting(true);
    setError(null);
    try {
      const sizeToUse = selectedDef.allowedSizes.includes(selectedSize)
        ? selectedSize
        : selectedDef.defaultSize;
      const res = await fetch(`/api/v1/desktops/${encodeURIComponent(targetDesktop.id)}/widgets`, {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({
          type: selectedDef.type,
          size: sizeToUse,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        widget?: WidgetInstanceDto;
        layoutVersion?: number;
        error?: { message?: string };
      } | null;

      if (!res.ok || !data?.widget || typeof data.layoutVersion !== "number") {
        setError(data?.error?.message ?? "No se pudo añadir el widget al escritorio");
        return;
      }

      onAdded({
        targetDesktopId: targetDesktop.id,
        widget: data.widget,
        layoutVersion: data.layoutVersion,
      });
    } catch {
      setError("Error de red al añadir el widget");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="widget-catalog-title"
      data-widget-catalog-dialog
    >
      <div className="bg-surface flex max-h-[90vh] w-full max-w-4xl flex-col gap-4 overflow-y-auto rounded-2xl border border-border/60 p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="widget-catalog-title" className="text-lg font-semibold text-fg">
              Añadir widget
            </h2>
            <p className="text-xs text-muted">
              Busca en el catálogo, comprueba la vista previa y elige el tamaño y escritorio de
              destino.
            </p>
          </div>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="widget-catalog-search" className="sr-only">
            Buscar widget
          </label>
          <input
            id="widget-catalog-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, descripción o categoría…"
            data-widget-catalog-search
            className="w-full rounded-lg border border-border/70 bg-surface px-3 py-2 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Categorías">
            <button
              type="button"
              onClick={() => setCategory("all")}
              data-widget-catalog-category="all"
              aria-pressed={category === "all"}
              className={
                category === "all"
                  ? "rounded-lg border border-accent bg-accent px-2.5 py-1 text-xs font-medium text-on-accent"
                  : "rounded-lg border border-border/60 bg-surface px-2.5 py-1 text-xs font-medium text-fg hover:bg-surface-subtle"
              }
            >
              Todos
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                data-widget-catalog-category={cat}
                aria-pressed={category === cat}
                className={
                  category === cat
                    ? "rounded-lg border border-accent bg-accent px-2.5 py-1 text-xs font-medium text-on-accent"
                    : "rounded-lg border border-border/60 bg-surface px-2.5 py-1 text-xs font-medium text-fg hover:bg-surface-subtle"
                }
              >
                {getWidgetCategoryLabel(cat)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2" data-widget-catalog-list>
            {filtered.length === 0 ? (
              <p
                className="rounded-xl border border-border/50 bg-surface p-4 text-sm text-muted"
                data-widget-catalog-empty
              >
                No hay widgets que coincidan con «{query.trim()}».
              </p>
            ) : (
              filtered.map((def) => {
                const isSelected = selectedDef?.type === def.type;
                return (
                  <button
                    key={def.type}
                    type="button"
                    onClick={() => {
                      setSelectedType(def.type);
                      setSelectedSize(def.defaultSize);
                      setError(null);
                    }}
                    data-widget-catalog-item={def.type}
                    aria-pressed={isSelected}
                    className={
                      isSelected
                        ? "flex flex-col gap-1 rounded-xl border border-accent bg-accent/10 p-3 text-left transition-colors"
                        : "flex flex-col gap-1 rounded-xl border border-border/60 bg-surface p-3 text-left hover:bg-surface-subtle transition-colors"
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-fg">{def.name}</span>
                      <span className="rounded-md border border-border/60 bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-muted">
                        {getWidgetCategoryLabel(def.category)}
                      </span>
                    </div>
                    <p className="text-xs text-muted">{def.description}</p>
                    <p className="text-[11px] text-muted">
                      Tamaños: {def.allowedSizes.join(" · ")}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          <div
            className="flex flex-col gap-3 rounded-xl border border-border/60 bg-surface-subtle/60 p-3"
            data-widget-catalog-preview
          >
            {selectedDef ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Vista previa · {selectedDef.name}
                  </span>
                  {previewDims && (
                    <span className="text-xs text-muted" data-widget-catalog-dims>
                      {previewDims.w}×{previewDims.h} celdas (lg)
                    </span>
                  )}
                </div>

                {previewWidget && (
                  <div className="min-h-[150px] pointer-events-none select-none" aria-hidden="true">
                    <WidgetFrame
                      id={previewWidget.id}
                      title={selectedDef.name}
                      size={previewWidget.size}
                      appearance={previewWidget.appearance}
                      forceStrong={overPhoto}
                    >
                      <WidgetBody widget={previewWidget} />
                    </WidgetFrame>
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <span className="text-xs font-medium text-fg">Tamaño inicial</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tamaño inicial">
                    {selectedDef.allowedSizes.map((size) => {
                      const active = selectedSize === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => setSelectedSize(size)}
                          data-widget-catalog-size={size}
                          aria-pressed={active}
                          className={
                            active
                              ? "rounded-lg border border-accent bg-accent px-3 py-1 text-xs font-semibold text-on-accent"
                              : "rounded-lg border border-border/60 bg-surface px-3 py-1 text-xs font-medium text-fg hover:bg-surface-subtle"
                          }
                        >
                          {size}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="widget-catalog-desktop" className="text-xs font-medium text-fg">
                    Escritorio de destino
                  </label>
                  <select
                    id="widget-catalog-desktop"
                    value={targetDesktop?.id ?? ""}
                    onChange={(e) => setTargetDesktopId(e.target.value)}
                    data-widget-catalog-target-desktop
                    className="rounded-lg border border-border/70 bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    {desktops.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                        {d.id === activeDesktopId ? " (activo)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {error && (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {error}
                  </p>
                )}

                <div className="mt-auto flex items-center justify-end gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={onClose}>
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    variant="primary"

                    disabled={submitting || !targetDesktop}
                    onClick={() => void handleAdd()}
                    data-widget-catalog-submit
                  >
                    {submitting
                      ? "Añadiendo…"
                      : `Añadir a «${targetDesktop?.name ?? "escritorio"}»`}
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted">
                Selecciona un widget del catálogo para ver su vista previa.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
