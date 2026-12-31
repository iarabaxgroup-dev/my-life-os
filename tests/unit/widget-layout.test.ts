import { isSafeLauncherHref } from "@/ui/desktops/widget-body";
import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import {
  colsForBreakpoint,
  hasLayoutOverlaps,
  isLayoutWithinBounds,
} from "@/modules/desktops/grid-config";
import {
  assertDesktopLayoutsValid,
  buildResponsiveGridLayouts,
  buildStarterWidgets,
  findNextFreePosition,
  validateWidgetLayoutsForDefinition,
} from "@/modules/widgets/layout";

describe("widget layout helpers (F2-04)", () => {
  it("los widgets iniciales de General caben sin solapes en lg (12), md (8) y sm (4)", () => {
    const starters = buildStarterWidgets();
    expect(starters).toHaveLength(3);
    const layouts = buildResponsiveGridLayouts(
      starters.map((w, idx) => ({
        id: `starter-${idx}`,
        type: w.type,
        size: w.size,
        layouts: w.layouts,
      })),
    );
    expect(hasLayoutOverlaps(layouts.lg ?? [])).toBe(false);
    expect(hasLayoutOverlaps(layouts.md ?? [])).toBe(false);
    expect(hasLayoutOverlaps(layouts.sm ?? [])).toBe(false);
    expect(isLayoutWithinBounds(layouts.lg ?? [], colsForBreakpoint("lg"))).toBe(true);
    expect(isLayoutWithinBounds(layouts.md ?? [], colsForBreakpoint("md"))).toBe(true);
    expect(isLayoutWithinBounds(layouts.sm ?? [], colsForBreakpoint("sm"))).toBe(true);
  });

  it("findNextFreePosition coloca un widget nuevo sin solapar los existentes", () => {
    const existing = [
      { x: 0, y: 0, w: 6, h: 2 },
      { x: 6, y: 0, w: 6, h: 2 },
    ];
    const next = findNextFreePosition(existing, 4, 2, 12);
    expect(next).toEqual({ x: 0, y: 2, w: 4, h: 2 });
  });

  it("rechaza layouts fuera de límites minW/maxW/minH/maxH o fuera de columnas (400)", () => {
    expect(() =>
      validateWidgetLayoutsForDefinition("clock", "S", {
        lg: { x: 0, y: 0, w: 1, h: 2 }, // minW en clock S lg es 2
        md: { x: 0, y: 0, w: 4, h: 2 },
        sm: { x: 0, y: 0, w: 4, h: 2 },
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateWidgetLayoutsForDefinition("clock", "S", {
        lg: { x: 10, y: 0, w: 4, h: 2 }, // x + w = 14 > 12
        md: { x: 0, y: 0, w: 4, h: 2 },
        sm: { x: 0, y: 0, w: 4, h: 2 },
      }),
    ).toThrow(ValidationError);
  });

  it("assertDesktopLayoutsValid detecta solapes entre dos widgets (400)", () => {
    expect(() =>
      assertDesktopLayoutsValid([
        {
          id: "w1",
          layouts: {
            lg: { x: 0, y: 0, w: 4, h: 2 },
            md: { x: 0, y: 0, w: 4, h: 2 },
            sm: { x: 0, y: 0, w: 4, h: 2 },
          },
        },
        {
          id: "w2",
          layouts: {
            lg: { x: 2, y: 0, w: 4, h: 2 }, // solapa con w1 en lg
            md: { x: 4, y: 0, w: 4, h: 2 },
            sm: { x: 0, y: 2, w: 4, h: 2 },
          },
        },
      ]),
    ).toThrow(ValidationError);
  });
});

describe("isSafeLauncherHref (CR80-2 defensa en profundidad cliente)", () => {
  it("acepta rutas internas válidas y URLs http/https", () => {
    expect(isSafeLauncherHref("/configuracion")).toBe(true);
    expect(isSafeLauncherHref("/escritorios?tab=general")).toBe(true);
    expect(isSafeLauncherHref("https://example.com/docs")).toBe(true);
    expect(isSafeLauncherHref("http://localhost:3000/test")).toBe(true);
  });

  it("rechaza esquemas peligrosos, protocol-relative y caracteres de control", () => {
    expect(isSafeLauncherHref("javascript:alert(1)")).toBe(false);
    expect(isSafeLauncherHref("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeLauncherHref("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeLauncherHref("//evil.example/phish")).toBe(false);
    expect(isSafeLauncherHref("/\\evil.example/phish")).toBe(false);
    expect(isSafeLauncherHref("/inicio\nSet-Cookie: a=b")).toBe(false);
    expect(isSafeLauncherHref("")).toBe(false);
  });
});
