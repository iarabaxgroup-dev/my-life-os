import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import {
  DESKTOP_NAME_MAX,
  buildDuplicateName,
  parseCreateDesktop,
  parseDesktopId,
  parseReorderDesktops,
  parseUpdateDesktop,
} from "@/modules/desktops/schema";

const UUID_1 = "0194b1a0-0000-7000-8000-000000000001";
const UUID_2 = "0194b1a0-0000-7000-8000-000000000002";

describe("desktops schema (F2-02)", () => {
  it("valida createDesktop y rechaza claves extra (Zod strict)", () => {
    expect(parseCreateDesktop({ name: "  Trabajo  ", icon: "briefcase" })).toEqual({
      name: "Trabajo",
      icon: "briefcase",
    });
    expect(() => parseCreateDesktop({ name: "Trabajo", userId: UUID_1 })).toThrow(ValidationError);
    expect(() => parseCreateDesktop({ name: "" })).toThrow(ValidationError);
    expect(() => parseCreateDesktop({ name: "Hola\u0000mundo" })).toThrow(ValidationError);
    expect(() => parseCreateDesktop({ name: "Ok", icon: "BAD ICON!" })).toThrow(ValidationError);
  });

  it("valida updateDesktop exigiendo al menos un campo", () => {
    expect(parseUpdateDesktop({ name: "Nuevo", isDefault: true })).toEqual({
      name: "Nuevo",
      isDefault: true,
    });
    expect(() => parseUpdateDesktop({})).toThrow(ValidationError);
    expect(() => parseUpdateDesktop({ spaceId: UUID_1 })).toThrow(ValidationError);
  });

  it("valida reorderDesktops sin duplicados ni vacíos", () => {
    expect(parseReorderDesktops({ ids: [UUID_2, UUID_1] })).toEqual({ ids: [UUID_2, UUID_1] });
    expect(() => parseReorderDesktops({ ids: [] })).toThrow(ValidationError);
    expect(() => parseReorderDesktops({ ids: [UUID_1, UUID_1] })).toThrow(ValidationError);
    expect(() => parseReorderDesktops({ ids: ["not-a-uuid"] })).toThrow(ValidationError);
  });

  it("valida UUIDs y trunca nombres duplicados al máximo permitido", () => {
    expect(parseDesktopId(UUID_1)).toBe(UUID_1);
    expect(() => parseDesktopId("abc")).toThrow(ValidationError);
    expect(buildDuplicateName("General")).toBe("General (copia)");
    const longName = "A".repeat(DESKTOP_NAME_MAX);
    const dup = buildDuplicateName(longName);
    expect(dup.length).toBeLessThanOrEqual(DESKTOP_NAME_MAX);
    expect(dup.endsWith(" (copia)")).toBe(true);
  });
});
