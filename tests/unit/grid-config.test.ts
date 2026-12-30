import { describe, expect, it } from "vitest";
import {
  DEFAULT_SPIKE_LAYOUTS,
  DESKTOP_BREAKPOINTS,
  DESKTOP_COLS,
  SPIKE_WIDGETS,
  cloneSpikeLayouts,
  hasLayoutOverlaps,
  isLayoutWithinBounds,
  resolveBreakpoint,
  type DesktopBreakpoint,
} from "@/modules/desktops/grid-config";

describe("grid-config (F2-01)", () => {
  it("define los 3 breakpoints y columnas de ARCHITECTURE.md §7", () => {
    expect(DESKTOP_BREAKPOINTS).toEqual({ lg: 1200, md: 768, sm: 0 });
    expect(DESKTOP_COLS).toEqual({ lg: 12, md: 8, sm: 4 });
  });

  it("resuelve el breakpoint correctamente en los límites exactos", () => {
    expect(resolveBreakpoint(1440)).toBe("lg");
    expect(resolveBreakpoint(1200)).toBe("lg");
    expect(resolveBreakpoint(1199)).toBe("md");
    expect(resolveBreakpoint(768)).toBe("md");
    expect(resolveBreakpoint(767)).toBe("sm");
    expect(resolveBreakpoint(390)).toBe("sm");
  });

  it("los layouts por defecto de los 3 breakpoints caben en columnas y no solapan", () => {
    const bps: DesktopBreakpoint[] = ["lg", "md", "sm"];
    for (const bp of bps) {
      const layout = DEFAULT_SPIKE_LAYOUTS[bp] ?? [];
      expect(layout).toHaveLength(SPIKE_WIDGETS.length);
      expect(hasLayoutOverlaps(layout)).toBe(false);
      expect(isLayoutWithinBounds(layout, DESKTOP_COLS[bp])).toBe(true);
    }
  });

  it("detecta solapes y elementos fuera de límites", () => {
    expect(
      hasLayoutOverlaps([
        { i: "a", x: 0, y: 0, w: 4, h: 2 },
        { i: "b", x: 3, y: 1, w: 4, h: 2 },
      ]),
    ).toBe(true);

    expect(
      hasLayoutOverlaps([
        { i: "a", x: 0, y: 0, w: 4, h: 2 },
        { i: "b", x: 4, y: 0, w: 4, h: 2 },
      ]),
    ).toBe(false);

    expect(isLayoutWithinBounds([{ i: "a", x: 3, y: 0, w: 2, h: 2 }], 4)).toBe(false);
    expect(isLayoutWithinBounds([{ i: "a", x: -1, y: 0, w: 2, h: 2 }], 4)).toBe(false);
  });

  it("cloneSpikeLayouts produce copias independientes", () => {
    const copy = cloneSpikeLayouts();
    const first = copy.lg?.[0];
    expect(first).toBeDefined();
    if (first) first.x = 99;
    expect(DEFAULT_SPIKE_LAYOUTS.lg?.[0]?.x).toBe(0);
  });
});
