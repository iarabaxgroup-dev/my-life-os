"use client";

import "react-grid-layout/css/styles.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveGridLayout,
  useContainerWidth,
  verticalCompactor,
  type Layout,
  type LayoutItem,
  type ResponsiveLayouts,
} from "react-grid-layout";
import {
  DESKTOP_BREAKPOINTS,
  DESKTOP_COLS,
  DESKTOP_MARGIN,
  DESKTOP_ROW_HEIGHT,
  colsForBreakpoint,
  hasLayoutOverlaps,
  layoutForBreakpoint,
  resolveBreakpoint,
  type DesktopBreakpoint,
} from "@/modules/desktops/grid-config";
import type { DesktopDto } from "@/modules/desktops/service";
import { buildResponsiveGridLayouts, type WidgetLayouts } from "@/modules/widgets/layout";
import { getWidgetDefinition, type WidgetAppearance } from "@/modules/widgets/registry";
import type { WidgetInstanceDto } from "@/modules/widgets/service";
import { Button } from "@/ui/components";
import { WidgetFrame } from "@/ui/widgets";
import { WidgetBody, widgetDisplayTitle } from "./widget-body";
import { WidgetConfigDialog, type WidgetConfigSavePayload } from "./widget-config-dialog";

const API_HEADERS: Readonly<Record<string, string>> = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

interface DesktopGridBoardProps {
  desktop: DesktopDto;
  initialWidgets: WidgetInstanceDto[];
}

function mergeLayoutsFromGrid(
  widgets: readonly WidgetInstanceDto[],
  allLayouts: ResponsiveLayouts<string>,
): WidgetInstanceDto[] {
  const byBp = {
    lg: new Map((allLayouts.lg ?? []).map((item) => [item.i, item])),
    md: new Map((allLayouts.md ?? []).map((item) => [item.i, item])),
    sm: new Map((allLayouts.sm ?? []).map((item) => [item.i, item])),
  };

  return widgets.map((widget) => {
    const pick = (bp: DesktopBreakpoint, item: LayoutItem | undefined) => {
      if (!item) {
        switch (bp) {
          case "lg":
            return widget.layouts.lg;
          case "md":
            return widget.layouts.md;
          case "sm":
            return widget.layouts.sm;
        }
      }
      return { x: item.x, y: item.y, w: item.w, h: item.h };
    };

    const nextLayouts: WidgetLayouts = {
      lg: pick("lg", byBp.lg.get(widget.id)),
      md: pick("md", byBp.md.get(widget.id)),
      sm: pick("sm", byBp.sm.get(widget.id)),
    };
    return { ...widget, layouts: nextLayouts };
  });
}

function hasAnyLayoutDelta(
  prev: readonly WidgetInstanceDto[],
  next: readonly WidgetInstanceDto[],
): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev.at(i);
    const b = next.at(i);
    if (!a || !b || a.id !== b.id) return true;
    const bps: readonly DesktopBreakpoint[] = ["lg", "md", "sm"];
    for (const bp of bps) {
      const ra = bp === "lg" ? a.layouts.lg : bp === "md" ? a.layouts.md : a.layouts.sm;
      const rb = bp === "lg" ? b.layouts.lg : bp === "md" ? b.layouts.md : b.layouts.sm;
      if (ra.x !== rb.x || ra.y !== rb.y || ra.w !== rb.w || ra.h !== rb.h) return true;
    }
  }
  return false;
}

export function DesktopGridBoard({ desktop, initialWidgets }: DesktopGridBoardProps) {
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true });
  const [editMode, setEditMode] = useState(false);
  const [widgets, setWidgets] = useState<WidgetInstanceDto[]>(initialWidgets);
  const [layoutVersion, setLayoutVersion] = useState<number>(desktop.layoutVersion);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [configuringId, setConfiguringId] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const widgetsRef = useRef<WidgetInstanceDto[]>(widgets);
  widgetsRef.current = widgets;
  const layoutVersionRef = useRef<number>(layoutVersion);
  layoutVersionRef.current = layoutVersion;

  const activeBreakpoint = resolveBreakpoint(width);
  const activeCols = colsForBreakpoint(activeBreakpoint);

  const displayedWidgets = useMemo(
    () => (editMode ? widgets : widgets.filter((w) => !w.hidden)),
    [editMode, widgets],
  );

  const gridLayouts = useMemo(() => {
    const base = buildResponsiveGridLayouts(displayedWidgets);
    const applyMode = (items: typeof base.lg) =>
      (items ?? []).map((item) => ({
        ...item,
        isDraggable: editMode,
        isResizable: editMode,
      }));
    return {
      lg: applyMode(base.lg),
      md: applyMode(base.md),
      sm: applyMode(base.sm),
    };
  }, [displayedWidgets, editMode]);

  const activeLayout = layoutForBreakpoint(gridLayouts, activeBreakpoint);
  const overlaps = hasLayoutOverlaps(activeLayout);

  const configuringWidget = useMemo(
    () => (configuringId ? (widgets.find((w) => w.id === configuringId) ?? null) : null),
    [configuringId, widgets],
  );

  useEffect(() => {
    if (!editMode) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !configuringId) {
        setEditMode(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editMode, configuringId]);

  const persistLayouts = useCallback(
    async (nextWidgets: WidgetInstanceDto[]) => {
      setErrorMessage(null);
      try {
        const res = await fetch(`/api/v1/desktops/${desktop.id}/layout`, {
          method: "PATCH",
          headers: API_HEADERS,
          body: JSON.stringify({
            layoutVersion: layoutVersionRef.current,
            widgets: nextWidgets.map((w) => ({ id: w.id, layouts: w.layouts })),
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          layoutVersion?: number;
          widgets?: WidgetInstanceDto[];
          error?: { message?: string };
        } | null;
        if (!res.ok) {
          setErrorMessage(data?.error?.message ?? "No se pudo guardar el diseño del escritorio");
          return;
        }
        if (typeof data?.layoutVersion === "number") {
          setLayoutVersion(data.layoutVersion);
        }
        if (Array.isArray(data?.widgets)) {
          setWidgets(data.widgets);
        }
        setStatusMessage("Diseño guardado");
      } catch {
        setErrorMessage("Error de red al guardar el diseño del escritorio");
      }
    },
    [desktop.id],
  );

  function handleLayoutChange(_current: Layout, allLayouts: ResponsiveLayouts<string>) {
    if (!editMode) return;
    const merged = mergeLayoutsFromGrid(widgetsRef.current, allLayouts);
    if (!hasAnyLayoutDelta(widgetsRef.current, merged)) return;
    setWidgets(merged);
  }

  function handleInteractionCommit(finalLayout: Layout) {
    if (!editMode) return;
    const byId = new Map(finalLayout.map((item) => [item.i, item]));
    const updated = widgetsRef.current.map((widget) => {
      const item = byId.get(widget.id);
      if (!item) return widget;
      const rect = { x: item.x, y: item.y, w: item.w, h: item.h };
      const nextLayouts: WidgetLayouts = {
        lg: activeBreakpoint === "lg" ? rect : widget.layouts.lg,
        md: activeBreakpoint === "md" ? rect : widget.layouts.md,
        sm: activeBreakpoint === "sm" ? rect : widget.layouts.sm,
      };
      return { ...widget, layouts: nextLayouts };
    });
    widgetsRef.current = updated;
    setWidgets(updated);
    void persistLayouts(updated);
  }

  async function patchWidget(
    widgetId: string,
    patch: Record<string, unknown>,
    successLabel: string,
  ): Promise<boolean> {
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/v1/widgets/${widgetId}`, {
        method: "PATCH",
        headers: API_HEADERS,
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => null)) as {
        widget?: WidgetInstanceDto;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.widget) {
        const msg = data?.error?.message ?? "No se pudo actualizar el widget";
        setErrorMessage(msg);
        setConfigError(msg);
        return false;
      }
      setWidgets((prev) => prev.map((w) => (w.id === widgetId ? data.widget! : w)));
      setStatusMessage(successLabel);
      return true;
    } catch {
      const msg = "Error de red al actualizar el widget";
      setErrorMessage(msg);
      setConfigError(msg);
      return false;
    }
  }

  async function handleToggleHidden(widget: WidgetInstanceDto) {
    await patchWidget(
      widget.id,
      { hidden: !widget.hidden },
      widget.hidden ? "Widget visible de nuevo" : "Widget ocultado",
    );
  }

  async function handleAppearanceChange(widget: WidgetInstanceDto, next: WidgetAppearance) {
    await patchWidget(widget.id, { appearance: next }, "Apariencia actualizada");
  }

  async function handleResetWidget(widget: WidgetInstanceDto) {
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/v1/widgets/${widget.id}/reset`, {
        method: "POST",
        headers: API_HEADERS,
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as {
        widget?: WidgetInstanceDto;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.widget) {
        setErrorMessage(data?.error?.message ?? "No se pudo restaurar el widget");
        return;
      }
      setWidgets((prev) => prev.map((w) => (w.id === widget.id ? data.widget! : w)));
      setStatusMessage("Configuración restaurada");
    } catch {
      setErrorMessage("Error de red al restaurar el widget");
    }
  }

  async function handleRemoveWidget(widget: WidgetInstanceDto) {
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/v1/widgets/${widget.id}`, {
        method: "DELETE",
        headers: API_HEADERS,
      });
      const data = (await res.json().catch(() => null)) as {
        deletedId?: string;
        layoutVersion?: number;
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(data?.error?.message ?? "No se pudo eliminar el widget");
        return;
      }
      setWidgets((prev) => prev.filter((w) => w.id !== widget.id));
      if (typeof data?.layoutVersion === "number") {
        setLayoutVersion(data.layoutVersion);
      }
      setStatusMessage("Widget eliminado");
    } catch {
      setErrorMessage("Error de red al eliminar el widget");
    }
  }

  async function handleSaveConfig(payload: WidgetConfigSavePayload) {
    if (!configuringWidget) return;
    setSavingConfig(true);
    setConfigError(null);
    const ok = await patchWidget(
      configuringWidget.id,
      {
        size: payload.size,
        config: payload.config,
        appearance: payload.appearance,
      },
      "Configuración guardada",
    );
    setSavingConfig(false);
    if (ok) {
      setConfiguringId(null);
    }
  }

  return (
    <section
      className="flex flex-col gap-4"
      aria-label={`Escritorio ${desktop.name}`}
      data-desktop-board={desktop.id}
      data-edit-mode={editMode ? "true" : "false"}
      data-breakpoint={activeBreakpoint}
      data-cols={activeCols}
      data-overlaps={overlaps ? "true" : "false"}
      data-layout-version={layoutVersion}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="font-medium text-fg" data-desktop-name>
            {desktop.name}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Cuadrícula <strong data-grid-breakpoint-label>{activeBreakpoint}</strong> ({activeCols}{" "}
            columnas)
          </span>
          {editMode && (
            <span className="rounded bg-accent/15 px-2 py-0.5 text-xs font-medium text-fg">
              Modo edición activo
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={editMode ? "primary" : "secondary"}
            onClick={() => {
              setEditMode((v) => !v);
              setStatusMessage(null);
            }}
            data-toggle-edit-mode
          >
            {editMode ? "Salir de edición" : "Editar escritorio"}
          </Button>
        </div>
      </div>

      {statusMessage && (
        <p role="status" className="text-xs text-muted" data-board-status>
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="text-xs text-danger" data-board-error>
          {errorMessage}
        </p>
      )}

      <div ref={containerRef} className="w-full min-w-0 overflow-x-hidden">
        {displayedWidgets.length === 0 ? (
          <div
            className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted"
            data-desktop-empty
          >
            {widgets.length === 0
              ? "Este escritorio todavía no tiene widgets."
              : "Todos los widgets están ocultos. Entra en modo edición para volver a mostrarlos."}
          </div>
        ) : (
          mounted && (
            <ResponsiveGridLayout
              width={width}
              layouts={gridLayouts}
              breakpoints={DESKTOP_BREAKPOINTS}
              cols={DESKTOP_COLS}
              rowHeight={DESKTOP_ROW_HEIGHT}
              margin={DESKTOP_MARGIN}
              containerPadding={[0, 0]}
              compactor={verticalCompactor}
              dragConfig={{
                enabled: editMode,
                bounded: true,
                handle: ".grid-drag-handle",
                threshold: 3,
              }}
              resizeConfig={{
                enabled: editMode,
                handles: ["se"],
              }}
              onLayoutChange={handleLayoutChange}
              onDragStop={handleInteractionCommit}
              onResizeStop={handleInteractionCommit}
            >
              {displayedWidgets.map((widget) => {
                const def = getWidgetDefinition(widget.type);
                const title = widgetDisplayTitle(widget, def?.name ?? widget.type);
                const item = activeLayout.find((l) => l.i === widget.id);
                const rect = item ? `${item.x},${item.y},${item.w},${item.h}` : "";
                return (
                  <div
                    key={widget.id}
                    data-widget-id={widget.id}
                    data-widget-type={widget.type}
                    data-widget-rect={rect}
                    className={editMode ? "select-none" : undefined}
                  >
                    <WidgetFrame
                      id={widget.id}
                      title={title}
                      size={widget.size}
                      editMode={editMode}
                      hidden={widget.hidden}
                      appearance={widget.appearance}
                      onToggleHidden={() => void handleToggleHidden(widget)}
                      onAppearanceChange={(next) => void handleAppearanceChange(widget, next)}
                      onConfigure={() => {
                        setConfigError(null);
                        setConfiguringId(widget.id);
                      }}
                      onResetConfig={() => void handleResetWidget(widget)}
                      onRemove={() => void handleRemoveWidget(widget)}
                    >
                      <WidgetBody widget={widget} />
                    </WidgetFrame>
                  </div>
                );
              })}
            </ResponsiveGridLayout>
          )
        )}
      </div>

      {configuringWidget && (
        <WidgetConfigDialog
          widget={configuringWidget}
          saving={savingConfig}
          error={configError}
          onCancel={() => setConfiguringId(null)}
          onSave={(payload) => void handleSaveConfig(payload)}
        />
      )}
    </section>
  );
}
