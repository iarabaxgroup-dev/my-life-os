"use client";

import type { ReactNode } from "react";
import {
  DEFAULT_WIDGET_APPEARANCE,
  WIDGET_APPEARANCE_VARIANTS,
  type WidgetAppearance,
  type WidgetAppearanceVariant,
  type WidgetSize,
} from "@/modules/widgets/registry";
import { Card } from "@/ui/components";
import { cn } from "@/ui/components/cn";

export interface WidgetFrameProps {
  id: string;
  title: string;
  size: WidgetSize;
  editMode?: boolean;
  hidden?: boolean;
  appearance?: Partial<WidgetAppearance>;
  /** D-039: fuerza tinte Strong cuando el widget se pinta sobre un fondo de foto. */
  forceStrong?: boolean;
  onToggleHidden?: () => void;
  onAppearanceChange?: (next: WidgetAppearance) => void;
  onConfigure?: () => void;
  onResetConfig?: () => void;
  onRemove?: () => void;
  children?: ReactNode;
  className?: string;
}

function variantClasses(variant: WidgetAppearanceVariant): string {
  switch (variant) {
    case "subtle":
      return "bg-surface/45 border-border/40";
    case "strong":
      return "glass-strong border-border/80 shadow-md";
    case "solid":
      return "bg-surface border-border backdrop-blur-none";
    case "default":
      return "";
  }
}

export function nextAppearanceVariant(current: WidgetAppearanceVariant): WidgetAppearanceVariant {
  const idx = WIDGET_APPEARANCE_VARIANTS.indexOf(current);
  const nextIdx = (idx + 1) % WIDGET_APPEARANCE_VARIANTS.length;
  return WIDGET_APPEARANCE_VARIANTS.at(nextIdx) ?? "default";
}

/**
 * Contenedor estándar de widgets (F2-03, DSK-8).
 * - En lectura: oculta el widget si `hidden === true`; respeta `showHeader` y la apariencia.
 * - En edición: expone asa de arrastre táctil (`.grid-drag-handle`), estado oculto y acciones
 *   de ocultar/mostrar, cambiar apariencia, configurar, restaurar configuración y eliminar.
 */
export function WidgetFrame({
  id,
  title,
  size,
  editMode = false,
  hidden = false,
  appearance,
  forceStrong = false,
  onToggleHidden,
  onAppearanceChange,
  onConfigure,
  onResetConfig,
  onRemove,
  children,
  className,
}: WidgetFrameProps) {
  if (hidden && !editMode) {
    return null;
  }

  const resolvedAppearance: WidgetAppearance = {
    variant: appearance?.variant ?? DEFAULT_WIDGET_APPEARANCE.variant,
    accent: appearance?.accent ?? DEFAULT_WIDGET_APPEARANCE.accent,
    showHeader: appearance?.showHeader ?? DEFAULT_WIDGET_APPEARANCE.showHeader,
  };

  const effectiveVariant: WidgetAppearanceVariant =
    forceStrong && resolvedAppearance.variant !== "solid" ? "strong" : resolvedAppearance.variant;

  const showHeaderBar = editMode || resolvedAppearance.showHeader;

  function handleCycleAppearance() {
    if (!onAppearanceChange) return;
    onAppearanceChange({
      ...resolvedAppearance,
      variant: nextAppearanceVariant(resolvedAppearance.variant),
    });
  }

  return (
    <Card
      data-widget-frame={id}
      data-widget-size={size}
      data-widget-variant={resolvedAppearance.variant}
      data-widget-effective-variant={effectiveVariant}
      data-widget-strong-forced={forceStrong ? "true" : "false"}
      data-widget-accent={resolvedAppearance.accent ?? undefined}
      data-widget-hidden={hidden ? "true" : "false"}
      data-widget-edit={editMode ? "true" : "false"}
      className={cn(
        "flex h-full w-full flex-col overflow-hidden p-4 transition-colors",
        variantClasses(effectiveVariant),
        hidden && editMode ? "opacity-65 ring-1 ring-dashed ring-border" : "",
        className,
      )}
    >
      {showHeaderBar && (
        <header
          className={cn(
            "flex items-center justify-between gap-2 pb-2",
            editMode
              ? "grid-drag-handle cursor-grab touch-none border-b border-border/50 active:cursor-grabbing"
              : "border-b border-border/30",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-sm font-semibold text-fg">{title}</h2>
            {hidden && editMode && (
              <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-muted">
                Oculto
              </span>
            )}
          </div>

          {editMode && (
            <div
              className="flex shrink-0 items-center gap-1"
              role="toolbar"
              aria-label={`Acciones de ${title}`}
            >
              {onToggleHidden && (
                <button
                  type="button"
                  onClick={onToggleHidden}
                  aria-label={hidden ? `Mostrar ${title}` : `Ocultar ${title}`}
                  className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {hidden ? "Mostrar" : "Ocultar"}
                </button>
              )}
              {onAppearanceChange && (
                <button
                  type="button"
                  onClick={handleCycleAppearance}
                  aria-label={`Cambiar apariencia de ${title}`}
                  className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Apariencia
                </button>
              )}
              {onConfigure && (
                <button
                  type="button"
                  onClick={onConfigure}
                  aria-label={`Configurar ${title}`}
                  className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Configurar
                </button>
              )}
              {onResetConfig && (
                <button
                  type="button"
                  onClick={onResetConfig}
                  aria-label={`Restaurar configuración de ${title}`}
                  className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Restaurar
                </button>
              )}
              {onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  aria-label={`Eliminar ${title}`}
                  className="rounded px-2 py-1 text-xs text-danger hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Eliminar
                </button>
              )}
            </div>
          )}
        </header>
      )}

      <div className={cn("min-h-0 flex-1 overflow-auto", showHeaderBar ? "pt-3" : "")}>
        {hidden && editMode ? (
          <p className="text-xs text-muted">
            Este widget está oculto fuera del modo edición. Pulsa «Mostrar» para hacerlo visible.
          </p>
        ) : (
          children
        )}
      </div>
    </Card>
  );
}
