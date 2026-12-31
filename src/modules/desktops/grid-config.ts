import { collides, type Layout, type LayoutItem, type ResponsiveLayouts } from "react-grid-layout";

export type DesktopBreakpoint = "lg" | "md" | "sm";

/**
 * Breakpoints y columnas definidos en ARCHITECTURE.md §7 (medidos por ancho de contenedor, D-040):
 * - `lg ≥ 1200 px`: 12 columnas
 * - `md ≥ 768 px`: 8 columnas
 * - `sm < 768 px`: 4 columnas
 */
export const DESKTOP_BREAKPOINTS: Readonly<Record<DesktopBreakpoint, number>> = {
  lg: 1200,
  md: 768,
  sm: 0,
};

export const DESKTOP_COLS: Readonly<Record<DesktopBreakpoint, number>> = {
  lg: 12,
  md: 8,
  sm: 4,
};

export const DESKTOP_ROW_HEIGHT = 80;
export const DESKTOP_MARGIN: readonly [number, number] = [16, 16];

export function resolveBreakpoint(width: number): DesktopBreakpoint {
  if (width >= DESKTOP_BREAKPOINTS.lg) return "lg";
  if (width >= DESKTOP_BREAKPOINTS.md) return "md";
  return "sm";
}

export function colsForBreakpoint(bp: DesktopBreakpoint): number {
  switch (bp) {
    case "lg":
      return DESKTOP_COLS.lg;
    case "md":
      return DESKTOP_COLS.md;
    case "sm":
      return DESKTOP_COLS.sm;
  }
}

export function layoutForBreakpoint(
  layouts: ResponsiveLayouts<DesktopBreakpoint>,
  bp: DesktopBreakpoint,
): Layout {
  switch (bp) {
    case "lg":
      return layouts.lg ?? [];
    case "md":
      return layouts.md ?? [];
    case "sm":
      return layouts.sm ?? [];
  }
}

/** Devuelve true si dos widgets del layout se solapan. */
export function hasLayoutOverlaps(items: Layout): boolean {
  for (let i = 0; i < items.length; i += 1) {
    const a = items.at(i);
    if (!a) continue;
    for (let j = i + 1; j < items.length; j += 1) {
      const b = items.at(j);
      if (!b) continue;
      if (collides(a, b)) return true;
    }
  }
  return false;
}

/** Verifica que todos los elementos caben dentro de `[0, cols)` con dimensiones positivas. */
export function isLayoutWithinBounds(items: Layout, cols: number): boolean {
  return items.every(
    (item) => item.x >= 0 && item.y >= 0 && item.w >= 1 && item.h >= 1 && item.x + item.w <= cols,
  );
}

export interface SpikeWidgetMeta {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
}

export const SPIKE_WIDGETS: readonly SpikeWidgetMeta[] = [
  { id: "clock", title: "Reloj", subtitle: "Hora local y fecha" },
  { id: "tasks", title: "Tareas hoy", subtitle: "Pendientes prioritarios" },
  { id: "finance", title: "Resumen finanzas", subtitle: "Saldo y presupuesto mensual" },
  { id: "notes", title: "Notas rápidas", subtitle: "Borrador provisional" },
];

export const DEFAULT_SPIKE_LAYOUTS: ResponsiveLayouts<DesktopBreakpoint> = {
  lg: [
    { i: "clock", x: 0, y: 0, w: 4, h: 2, minW: 2, maxW: 6, minH: 2, maxH: 4 },
    { i: "tasks", x: 4, y: 0, w: 4, h: 3, minW: 3, maxW: 8, minH: 2, maxH: 6 },
    { i: "finance", x: 8, y: 0, w: 4, h: 3, minW: 3, maxW: 8, minH: 2, maxH: 6 },
    { i: "notes", x: 0, y: 2, w: 4, h: 2, minW: 2, maxW: 8, minH: 2, maxH: 6 },
  ],
  md: [
    { i: "clock", x: 0, y: 0, w: 4, h: 2, minW: 2, maxW: 8, minH: 2, maxH: 4 },
    { i: "tasks", x: 4, y: 0, w: 4, h: 3, minW: 2, maxW: 8, minH: 2, maxH: 6 },
    { i: "finance", x: 0, y: 2, w: 4, h: 3, minW: 2, maxW: 8, minH: 2, maxH: 6 },
    { i: "notes", x: 4, y: 3, w: 4, h: 2, minW: 2, maxW: 8, minH: 2, maxH: 6 },
  ],
  sm: [
    { i: "clock", x: 0, y: 0, w: 4, h: 2, minW: 2, maxW: 4, minH: 2, maxH: 4 },
    { i: "tasks", x: 0, y: 2, w: 4, h: 2, minW: 2, maxW: 4, minH: 2, maxH: 6 },
    { i: "finance", x: 0, y: 4, w: 4, h: 2, minW: 2, maxW: 4, minH: 2, maxH: 6 },
    { i: "notes", x: 0, y: 6, w: 4, h: 2, minW: 2, maxW: 4, minH: 2, maxH: 6 },
  ],
};

export function cloneSpikeLayouts(): ResponsiveLayouts<DesktopBreakpoint> {
  const cloneList = (list: Layout | undefined): LayoutItem[] =>
    (list ?? []).map((item) => ({ ...item }));
  return {
    lg: cloneList(DEFAULT_SPIKE_LAYOUTS.lg),
    md: cloneList(DEFAULT_SPIKE_LAYOUTS.md),
    sm: cloneList(DEFAULT_SPIKE_LAYOUTS.sm),
  };
}
