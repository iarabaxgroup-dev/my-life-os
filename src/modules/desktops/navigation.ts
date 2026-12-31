export interface DesktopShortcutKeyEvent {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

export const SWIPE_MIN_DISTANCE_PX = 60;
export const SWIPE_HORIZONTAL_RATIO = 1.5;

/**
 * Comprueba si el foco actual está en un campo editable (input, textarea, select o contentEditable)
 * para que los atajos de navegación entre escritorios nunca interfieran al escribir (F2-07).
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === "function" && el.getAttribute("contenteditable") === "true") {
    return true;
  }
  if (
    typeof el.closest === "function" &&
    el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
  ) {
    return true;
  }
  return false;
}

/**
 * Resuelve atajos de teclado para cambiar de escritorio (F2-07):
 * - `Alt + 1..9`: salta al escritorio N (1-based) si existe.
 * - `Alt + ArrowRight`: siguiente escritorio (circular).
 * - `Alt + ArrowLeft`: escritorio anterior (circular).
 * Ignora combinaciones con Ctrl/Meta/Shift o cuando hay ≤ 1 escritorio.
 */
export function resolveDesktopShortcutIndex(
  event: DesktopShortcutKeyEvent,
  currentIndex: number,
  count: number,
): number | null {
  if (count <= 1) return null;
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;

  if (event.key === "ArrowRight") {
    return (currentIndex + 1) % count;
  }
  if (event.key === "ArrowLeft") {
    return (currentIndex - 1 + count) % count;
  }
  if (/^[1-9]$/.test(event.key)) {
    const idx = Number(event.key) - 1;
    return idx < count ? idx : null;
  }
  return null;
}

/**
 * Determina si un gesto táctil horizontal en móvil debe cambiar de escritorio (F2-07):
 * - Desactivado en modo edición para no interferir con el arrastre de widgets.
 * - Requiere ≥ 60 px horizontales y predominancia horizontal (|dx| > 1.5 * |dy|).
 * Devuelve `1` (siguiente), `-1` (anterior) o `0` (sin cambio).
 */
export function resolveSwipeDirection(dx: number, dy: number, editMode: boolean): -1 | 0 | 1 {
  if (editMode) return 0;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < SWIPE_MIN_DISTANCE_PX) return 0;
  if (absX <= absY * SWIPE_HORIZONTAL_RATIO) return 0;
  return dx < 0 ? 1 : -1;
}
