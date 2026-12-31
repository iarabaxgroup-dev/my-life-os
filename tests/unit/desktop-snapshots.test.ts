import { describe, expect, it } from "vitest";
import {
  createDesktopSnapshotSchema,
  getSnapshotReasonLabel,
  MAX_DESKTOP_SNAPSHOTS,
} from "@/modules/desktops";

describe("desktop snapshot helpers and schemas (F2-09)", () => {
  it("mantiene límite de 20 instantáneas y etiquetas legibles en español", () => {
    expect(MAX_DESKTOP_SNAPSHOTS).toBe(20);
    expect(getSnapshotReasonLabel("manual")).toBe("Manual");
    expect(getSnapshotReasonLabel("pre_restore")).toBe("Antes de restaurar");
    expect(getSnapshotReasonLabel("pre_delete")).toBe("Antes de eliminar");
    expect(getSnapshotReasonLabel("auto")).toBe("Automática");
  });

  it("createDesktopSnapshotSchema acepta cuerpo vacío/etiqueta limpia y rechaza claves extra o control chars", () => {
    expect(createDesktopSnapshotSchema.safeParse({}).success).toBe(true);
    expect(
      createDesktopSnapshotSchema.safeParse({ reason: "manual", label: "Antes de cambios" })
        .success,
    ).toBe(true);
    expect(createDesktopSnapshotSchema.safeParse({ extra: 1 }).success).toBe(false);
    expect(createDesktopSnapshotSchema.safeParse({ reason: "pre_delete" }).success).toBe(false);
    expect(createDesktopSnapshotSchema.safeParse({ label: "malo\u0007" }).success).toBe(false);
  });
});
