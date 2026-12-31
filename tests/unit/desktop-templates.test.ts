import { describe, expect, it } from "vitest";
import {
  applyDesktopTemplateSchema,
  createDesktopTemplateSchema,
  SYSTEM_DESKTOP_TEMPLATES,
} from "@/modules/desktops";
import { validateWidgetInstanceInput } from "@/modules/widgets";

describe("desktop templates schemas and system seeds (F2-10)", () => {
  it("define las 5 plantillas de sistema con widgets válidos contra el registro", () => {
    expect(SYSTEM_DESKTOP_TEMPLATES.map((t) => t.name)).toEqual([
      "General",
      "Organización",
      "Personal",
      "Finanzas",
      "Cocina",
    ]);
    for (const tpl of SYSTEM_DESKTOP_TEMPLATES) {
      expect(tpl.data.widgets.length).toBeGreaterThan(0);
      for (const w of tpl.data.widgets) {
        expect(() =>
          validateWidgetInstanceInput({
            type: w.type,
            size: w.size,
            config: w.config,
            appearance: w.appearance,
            hidden: w.hidden,
          }),
        ).not.toThrow();
      }
    }
  });

  it("createDesktopTemplateSchema y applyDesktopTemplateSchema rechazan claves extra y combinaciones inválidas", () => {
    expect(createDesktopTemplateSchema.safeParse({ name: "Mi plantilla" }).success).toBe(true);
    expect(createDesktopTemplateSchema.safeParse({ name: "Mi plantilla", extra: 1 }).success).toBe(
      false,
    );
    expect(
      createDesktopTemplateSchema.safeParse({
        name: "Ambos",
        sourceDesktopId: "01a2ca9c-5d0b-70a1-a25b-0c79c495176a",
        data: { version: 1, background: { kind: "none" }, widgets: [] },
      }).success,
    ).toBe(false);
    expect(
      applyDesktopTemplateSchema.safeParse({
        desktopId: "01a2ca9c-5d0b-70a1-a25b-0c79c495176a",
      }).success,
    ).toBe(true);
    expect(applyDesktopTemplateSchema.safeParse({ desktopId: "no-uuid" }).success).toBe(false);
  });
});
