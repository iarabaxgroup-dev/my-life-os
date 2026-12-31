"use client";

import "react-grid-layout/css/styles.css";
import { useState } from "react";
import {
  ResponsiveGridLayout,
  useContainerWidth,
  verticalCompactor,
  type Layout,
  type ResponsiveLayouts,
} from "react-grid-layout";
import {
  DESKTOP_BREAKPOINTS,
  DESKTOP_COLS,
  DESKTOP_MARGIN,
  DESKTOP_ROW_HEIGHT,
  SPIKE_WIDGETS,
  cloneSpikeLayouts,
  colsForBreakpoint,
  hasLayoutOverlaps,
  layoutForBreakpoint,
  resolveBreakpoint,
  type DesktopBreakpoint,
} from "@/modules/desktops/grid-config";
import { Button, Card } from "@/ui/components";

export function GridSpike() {
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true });
  const [editMode, setEditMode] = useState(false);
  const [layouts, setLayouts] = useState<ResponsiveLayouts<DesktopBreakpoint>>(() =>
    cloneSpikeLayouts(),
  );

  const activeBreakpoint = resolveBreakpoint(width);
  const activeLayout: Layout = layoutForBreakpoint(layouts, activeBreakpoint);
  const overlaps = hasLayoutOverlaps(activeLayout);
  const activeCols = colsForBreakpoint(activeBreakpoint);

  function handleLayoutChange(_current: Layout, allLayouts: ResponsiveLayouts<string>) {
    setLayouts((prev) => ({
      lg: allLayouts.lg ?? prev.lg,
      md: allLayouts.md ?? prev.md,
      sm: allLayouts.sm ?? prev.sm,
    }));
  }

  function resetLayouts() {
    setLayouts(cloneSpikeLayouts());
  }

  return (
    <div
      className="flex flex-col gap-4"
      data-grid-spike
      data-edit-mode={editMode ? "true" : "false"}
      data-breakpoint={activeBreakpoint}
      data-cols={activeCols}
      data-overlaps={overlaps ? "true" : "false"}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <span>
            Breakpoint: <strong data-grid-breakpoint-label>{activeBreakpoint}</strong> ({activeCols}{" "}
            columnas)
          </span>
          <span>
            Modo: <strong>{editMode ? "Edición" : "Lectura"}</strong>
          </span>
          <span>
            Solapes: <strong>{overlaps ? "Sí" : "Ninguno"}</strong>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={editMode ? "primary" : "secondary"}
            onClick={() => setEditMode((v) => !v)}
          >
            {editMode ? "Salir de modo edición" : "Activar modo edición"}
          </Button>
          <Button type="button" variant="secondary" onClick={resetLayouts}>
            Restablecer diseño
          </Button>
        </div>
      </div>

      <div ref={containerRef} className="w-full min-w-0">
        {mounted && (
          <ResponsiveGridLayout
            width={width}
            layouts={layouts}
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
          >
            {SPIKE_WIDGETS.map((widget) => {
              const item = activeLayout.find((l) => l.i === widget.id);
              const rect = item ? `${item.x},${item.y},${item.w},${item.h}` : "";
              return (
                <div
                  key={widget.id}
                  data-widget-id={widget.id}
                  data-widget-rect={rect}
                  className="select-none"
                >
                  <Card className="flex h-full w-full flex-col justify-between p-4">
                    <div
                      className={
                        editMode
                          ? "grid-drag-handle flex cursor-grab items-center justify-between gap-2 touch-none border-b border-border/50 pb-2 active:cursor-grabbing"
                          : "grid-drag-handle flex items-center justify-between gap-2 border-b border-border/30 pb-2"
                      }
                    >
                      <span className="font-semibold">{widget.title}</span>
                      <span className="text-xs text-muted">{editMode ? "Mover" : rect}</span>
                    </div>
                    <p className="mt-2 text-sm text-muted">{widget.subtitle}</p>
                  </Card>
                </div>
              );
            })}
          </ResponsiveGridLayout>
        )}
      </div>
    </div>
  );
}
