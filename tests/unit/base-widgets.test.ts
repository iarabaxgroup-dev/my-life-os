import { describe, expect, it } from "vitest";
import { createNoteSchema, updateNoteSchema } from "@/modules/notes";
import { isSafeLauncherHref, isValidTimeZone, validateWidgetConfig } from "@/modules/widgets";

describe("F2-11: validación de widgets base y esquemas de Note", () => {
  it("clock acepta zona horaria IANA válida y rechaza zonas inválidas", () => {
    expect(isValidTimeZone("Europe/Madrid")).toBe(true);
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);

    const cfg = validateWidgetConfig("clock", {
      format24h: false,
      showSeconds: true,
      showDate: true,
      timezone: "UTC",
    });
    expect(cfg).toEqual({
      format24h: false,
      showSeconds: true,
      showDate: true,
      timezone: "UTC",
    });

    expect(() =>
      validateWidgetConfig("clock", { format24h: true, timezone: "Invalid/Zone" }),
    ).toThrow();
  });

  it("quick-launcher bloquea protocolos peligrosos y permite rutas internas y https", () => {
    expect(isSafeLauncherHref("/finanzas")).toBe(true);
    expect(isSafeLauncherHref("https://example.com/docs")).toBe(true);
    expect(isSafeLauncherHref("javascript:alert(1)")).toBe(false);
    expect(isSafeLauncherHref("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeLauncherHref("//evil.example")).toBe(false);

    expect(() =>
      validateWidgetConfig("quick-launcher", {
        columns: 2,
        items: [{ label: "XSS", href: "javascript:alert(1)" }],
      }),
    ).toThrow();
  });

  it("createNoteSchema y updateNoteSchema aplican .strict() y bloquean vacíos/control chars", () => {
    expect(createNoteSchema.safeParse({ content: "Comprar pan" }).success).toBe(true);
    expect(createNoteSchema.safeParse({ content: "   " }).success).toBe(false);
    expect(createNoteSchema.safeParse({ content: "Hola", extra: 1 }).success).toBe(false);
    expect(createNoteSchema.safeParse({ content: "Hola\u0000mundo" }).success).toBe(false);
    expect(updateNoteSchema.safeParse({ pinned: true }).success).toBe(true);
    expect(updateNoteSchema.safeParse({}).success).toBe(false);
    expect(updateNoteSchema.safeParse({ pinned: true, extra: 1 }).success).toBe(false);
  });
});
