import { describe, expect, it } from "vitest";
import {
  isEditableTarget,
  resolveDesktopShortcutIndex,
  resolveSwipeDirection,
} from "@/modules/desktops/navigation";

describe("desktop navigation helpers (F2-07)", () => {
  it("resolveDesktopShortcutIndex soporta Alt+1..9 y Alt+ArrowLeft/ArrowRight", () => {
    const base = { altKey: true, ctrlKey: false, metaKey: false, shiftKey: false };
    expect(resolveDesktopShortcutIndex({ ...base, key: "2" }, 0, 3)).toBe(1);
    expect(resolveDesktopShortcutIndex({ ...base, key: "3" }, 0, 3)).toBe(2);
    expect(resolveDesktopShortcutIndex({ ...base, key: "5" }, 0, 3)).toBeNull();
    expect(resolveDesktopShortcutIndex({ ...base, key: "ArrowRight" }, 2, 3)).toBe(0);
    expect(resolveDesktopShortcutIndex({ ...base, key: "ArrowLeft" }, 0, 3)).toBe(2);
    // Sin Alt o con Ctrl/Meta/Shift no dispara
    expect(resolveDesktopShortcutIndex({ ...base, altKey: false, key: "2" }, 0, 3)).toBeNull();
    expect(resolveDesktopShortcutIndex({ ...base, ctrlKey: true, key: "2" }, 0, 3)).toBeNull();
    expect(resolveDesktopShortcutIndex({ ...base, key: "2" }, 0, 1)).toBeNull();
  });

  it("isEditableTarget detecta inputs, textareas, selects y contenteditable", () => {
    expect(isEditableTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget({ tagName: "textarea" } as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget({ tagName: "SELECT" } as unknown as EventTarget)).toBe(true);
    expect(
      isEditableTarget({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget),
    ).toBe(true);
    expect(isEditableTarget({ tagName: "BUTTON" } as unknown as EventTarget)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  it("resolveSwipeDirection exige umbral horizontal y se desactiva en modo edición", () => {
    expect(resolveSwipeDirection(-80, 10, false)).toBe(1);
    expect(resolveSwipeDirection(80, -15, false)).toBe(-1);
    expect(resolveSwipeDirection(-40, 0, false)).toBe(0); // por debajo de 60 px
    expect(resolveSwipeDirection(-80, 70, false)).toBe(0); // demasiado vertical
    expect(resolveSwipeDirection(-120, 0, true)).toBe(0); // bloqueado en modo edición
  });
});
