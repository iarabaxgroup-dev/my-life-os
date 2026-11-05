import { describe, expect, it } from "vitest";
import { isCommonPassword } from "@/server/auth/common-passwords";

describe("contraseñas comunes", () => {
  it("rechaza una contraseña de la lista aunque cambie mayúsculas", () => {
    expect(isCommonPassword("Password123456")).toBe(true);
    expect(isCommonPassword("  qwerty123456 ")).toBe(true);
  });

  it("acepta una contraseña que no está en la lista", () => {
    expect(isCommonPassword("fake-first-user-pass-01")).toBe(false);
  });
});
