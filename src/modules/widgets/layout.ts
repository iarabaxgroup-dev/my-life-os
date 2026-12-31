import { collides, type LayoutItem, type ResponsiveLayouts } from "react-grid-layout";
import { z } from "zod";
import { ValidationError } from "@/core/errors";
import {
  colsForBreakpoint,
  hasLayoutOverlaps,
  isLayoutWithinBounds,
  type DesktopBreakpoint,
} from "@/modules/desktops/grid-config";
import {
  DEFAULT_WIDGET_APPEARANCE,
  WIDGET_BREAKPOINTS,
  getDefaultWidgetConfig,
  resolveWidgetDimensions,
  type WidgetAppearance,
  type WidgetBreakpoint,
  type WidgetDimensions,
  type WidgetSize,
} from "./registry";

export interface WidgetBreakpointRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WidgetLayouts {
  lg: WidgetBreakpointRect;
  md: WidgetBreakpointRect;
  sm: WidgetBreakpointRect;
}

export const widgetBreakpointRectSchema = z.strictObject({
  x: z.number().int().min(0).max(11),
  y: z.number().int().min(0).max(200),
  w: z.number().int().min(1).max(12),
  h: z.number().int().min(1).max(20),
});

export const widgetLayoutsSchema = z.strictObject({
  lg: widgetBreakpointRectSchema,
  md: widgetBreakpointRectSchema,
  sm: widgetBreakpointRectSchema,
});

export function rectForBreakpoint(
  layouts: WidgetLayouts,
  bp: DesktopBreakpoint,
): WidgetBreakpointRect {
  switch (bp) {
    case "lg":
      return layouts.lg;
    case "md":
      return layouts.md;
    case "sm":
      return layouts.sm;
  }
}

export function validateRectForDimensions(
  rect: WidgetBreakpointRect,
  dims: WidgetDimensions,
  bp: WidgetBreakpoint,
  fieldPath: (string | number)[] = ["layouts", bp],
): void {
  const cols = colsForBreakpoint(bp);
  if (rect.w < dims.minW || rect.w > dims.maxW) {
    throw new ValidationError(
      `El ancho del widget en ${bp} debe estar entre ${dims.minW} y ${dims.maxW}`,
      {
        details: [
          {
            path: [...fieldPath, "w"],
            code: "custom",
            message: `Ancho fuera de límites (${dims.minW}..${dims.maxW})`,
          },
        ],
      },
    );
  }
  if (rect.h < dims.minH || rect.h > dims.maxH) {
    throw new ValidationError(
      `El alto del widget en ${bp} debe estar entre ${dims.minH} y ${dims.maxH}`,
      {
        details: [
          {
            path: [...fieldPath, "h"],
            code: "custom",
            message: `Alto fuera de límites (${dims.minH}..${dims.maxH})`,
          },
        ],
      },
    );
  }
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > cols) {
    throw new ValidationError(`El widget se sale de la cuadrícula de ${cols} columnas en ${bp}`, {
      details: [
        {
          path: [...fieldPath, "x"],
          code: "custom",
          message: `Debe cumplir x >= 0 y x + w <= ${cols}`,
        },
      ],
    });
  }
}

export function validateWidgetLayoutsForDefinition(
  type: string,
  size: WidgetSize,
  rawLayouts: unknown,
  basePath: (string | number)[] = ["layouts"],
): WidgetLayouts {
  const parsed = widgetLayoutsSchema.safeParse(rawLayouts);
  if (!parsed.success) {
    throw ValidationError.fromZod(parsed.error.issues, "Posición de widget no válida");
  }
  for (const bp of WIDGET_BREAKPOINTS) {
    const dims = resolveWidgetDimensions(type, size, bp);
    validateRectForDimensions(rectForBreakpoint(parsed.data, bp), dims, bp, [...basePath, bp]);
  }
  return parsed.data;
}

/** Encuentra la primera posición libre sin solapes para un widget `(w, h)` en `cols` columnas. */
export function findNextFreePosition(
  existing: readonly WidgetBreakpointRect[],
  w: number,
  h: number,
  cols: number,
): WidgetBreakpointRect {
  const clampedW = Math.min(Math.max(1, w), cols);
  const clampedH = Math.max(1, h);
  const items: LayoutItem[] = existing.map((rect, idx) => ({
    i: String(idx),
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h,
  }));

  for (let y = 0; y < 200; y += 1) {
    for (let x = 0; x <= cols - clampedW; x += 1) {
      const candidate: LayoutItem = { i: "candidate", x, y, w: clampedW, h: clampedH };
      const hits = items.some((item) => collides(item, candidate));
      if (!hits) {
        return { x, y, w: clampedW, h: clampedH };
      }
    }
  }
  const maxY = existing.reduce((acc, r) => Math.max(acc, r.y + r.h), 0);
  return { x: 0, y: maxY, w: clampedW, h: clampedH };
}

/** Valida que el conjunto completo de widgets no tiene solapes ni sale de los límites en ningún breakpoint. */
export function assertDesktopLayoutsValid(
  entries: readonly { id: string; layouts: WidgetLayouts }[],
): void {
  for (const bp of WIDGET_BREAKPOINTS) {
    const cols = colsForBreakpoint(bp);
    const list: LayoutItem[] = entries.map((entry) => {
      const r = rectForBreakpoint(entry.layouts, bp);
      return { i: entry.id, x: r.x, y: r.y, w: r.w, h: r.h };
    });
    if (!isLayoutWithinBounds(list, cols)) {
      throw new ValidationError(`El diseño en ${bp} excede el límite de ${cols} columnas`, {
        details: [{ path: ["widgets"], code: "custom", message: `Fuera de límites en ${bp}` }],
      });
    }
    if (hasLayoutOverlaps(list)) {
      throw new ValidationError(`El diseño en ${bp} contiene widgets solapados`, {
        details: [{ path: ["widgets"], code: "custom", message: `Solape detectado en ${bp}` }],
      });
    }
  }
}

export interface WidgetLayoutSource {
  id: string;
  type: string;
  size: WidgetSize;
  layouts: WidgetLayouts;
}

/** Convierte una lista de instancias en `ResponsiveLayouts` con límites `minW/maxW/minH/maxH` del registro. */
export function buildResponsiveGridLayouts(
  widgets: readonly WidgetLayoutSource[],
): ResponsiveLayouts<DesktopBreakpoint> {
  const buildFor = (bp: DesktopBreakpoint): LayoutItem[] =>
    widgets.map((widget) => {
      const dims = resolveWidgetDimensions(widget.type, widget.size, bp);
      const rect = rectForBreakpoint(widget.layouts, bp);
      return {
        i: widget.id,
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        minW: dims.minW,
        maxW: dims.maxW,
        minH: dims.minH,
        maxH: dims.maxH,
      };
    });

  return {
    lg: buildFor("lg"),
    md: buildFor("md"),
    sm: buildFor("sm"),
  };
}

export interface StarterWidgetSeed {
  type: string;
  size: WidgetSize;
  layouts: WidgetLayouts;
  config: Record<string, unknown>;
  appearance: WidgetAppearance;
  hidden: boolean;
}

/** Widgets iniciales del escritorio General (sin solapes en lg/md/sm). */
export function buildStarterWidgets(): StarterWidgetSeed[] {
  return [
    {
      type: "clock",
      size: "S",
      layouts: {
        lg: { x: 0, y: 0, w: 3, h: 2 },
        md: { x: 0, y: 0, w: 4, h: 2 },
        sm: { x: 0, y: 0, w: 4, h: 2 },
      },
      config: getDefaultWidgetConfig("clock"),
      appearance: { ...DEFAULT_WIDGET_APPEARANCE },
      hidden: false,
    },
    {
      type: "quick-notes",
      size: "M",
      layouts: {
        lg: { x: 3, y: 0, w: 5, h: 3 },
        md: { x: 4, y: 0, w: 4, h: 3 },
        sm: { x: 0, y: 2, w: 4, h: 2 },
      },
      config: getDefaultWidgetConfig("quick-notes"),
      appearance: { ...DEFAULT_WIDGET_APPEARANCE },
      hidden: false,
    },
    {
      type: "quick-launcher",
      size: "M",
      layouts: {
        lg: { x: 8, y: 0, w: 4, h: 3 },
        md: { x: 0, y: 2, w: 4, h: 3 },
        sm: { x: 0, y: 4, w: 4, h: 2 },
      },
      config: {
        columns: 2,
        items: [
          { label: "Escritorios", href: "/escritorios" },
          { label: "Configuración", href: "/configuracion" },
        ],
      },
      appearance: { ...DEFAULT_WIDGET_APPEARANCE },
      hidden: false,
    },
  ];
}
