"use client";

import { useState, type FormEvent } from "react";
import {
  getWidgetDefinition,
  type WidgetAppearance,
  type WidgetSize,
} from "@/modules/widgets/registry";
import type { WidgetInstanceDto } from "@/modules/widgets/service";
import { Button, Card } from "@/ui/components";
import { isSafeLauncherHref } from "./widget-body";

const CLOCK_TIMEZONES = [
  "Europe/Madrid",
  "Atlantic/Canary",
  "UTC",
  "Europe/London",
  "America/New_York",
  "America/Mexico_City",
  "America/Argentina/Buenos_Aires",
  "Asia/Tokyo",
] as const;

export interface WidgetConfigSavePayload {
  size: WidgetSize;
  config: Record<string, unknown>;
  appearance: WidgetAppearance;
}

interface WidgetConfigDialogProps {
  widget: WidgetInstanceDto;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (payload: WidgetConfigSavePayload) => void;
}

export function WidgetConfigDialog({
  widget,
  saving,
  error,
  onCancel,
  onSave,
}: WidgetConfigDialogProps) {
  const def = getWidgetDefinition(widget.type);
  const allowedSizes: readonly WidgetSize[] = def?.allowedSizes ?? ["S", "M", "L", "XL"];

  const [size, setSize] = useState<WidgetSize>(widget.size);
  const [showHeader, setShowHeader] = useState<boolean>(widget.appearance.showHeader);

  // Clock fields
  const [format24h, setFormat24h] = useState<boolean>(
    typeof widget.config.format24h === "boolean" ? widget.config.format24h : true,
  );
  const [showSeconds, setShowSeconds] = useState<boolean>(
    typeof widget.config.showSeconds === "boolean" ? widget.config.showSeconds : false,
  );
  const [showDate, setShowDate] = useState<boolean>(
    typeof widget.config.showDate === "boolean" ? widget.config.showDate : true,
  );
  const [timezone, setTimezone] = useState<string>(
    typeof widget.config.timezone === "string" && widget.config.timezone.trim().length > 0
      ? widget.config.timezone.trim()
      : "Europe/Madrid",
  );

  // Quick-notes fields
  const [notesTitle, setNotesTitle] = useState<string>(
    typeof widget.config.title === "string" ? widget.config.title : "Notas rápidas",
  );
  const [notesPlaceholder, setNotesPlaceholder] = useState<string>(
    typeof widget.config.placeholder === "string"
      ? widget.config.placeholder
      : "Escribe una nota rápida…",
  );

  // Quick-launcher fields
  const [launcherCols, setLauncherCols] = useState<number>(
    typeof widget.config.columns === "number" ? widget.config.columns : 2,
  );
  const [launcherItems, setLauncherItems] = useState<{ label: string; href: string }[]>(() => {
    if (!Array.isArray(widget.config.items)) return [];
    return widget.config.items
      .filter(
        (it): it is { label: string; href: string } =>
          Boolean(it) &&
          typeof (it as { label?: unknown }).label === "string" &&
          typeof (it as { href?: unknown }).href === "string",
      )
      .map((it) => ({ label: it.label, href: it.href }));
  });
  const [newLabel, setNewLabel] = useState("");
  const [newHref, setNewHref] = useState("");
  const [launcherError, setLauncherError] = useState<string | null>(null);

  function handleAddLauncherItem() {
    const label = newLabel.trim();
    const href = newHref.trim();
    if (!label || !href || launcherItems.length >= 12) return;
    if (!isSafeLauncherHref(href)) {
      setLauncherError("Solo se permiten rutas internas (/...) o enlaces http(s) válidos.");
      return;
    }
    setLauncherError(null);
    setLauncherItems((prev) => [...prev, { label, href }]);
    setNewLabel("");
    setNewHref("");
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    let config: Record<string, unknown> = { ...widget.config };
    if (widget.type === "clock") {
      config = { format24h, showSeconds, showDate, timezone };
    } else if (widget.type === "quick-notes") {
      config = { title: notesTitle.trim(), placeholder: notesPlaceholder.trim() };
    } else if (widget.type === "quick-launcher") {
      config = { columns: launcherCols, items: launcherItems };
    }
    onSave({
      size,
      config,
      appearance: {
        ...widget.appearance,
        showHeader,
      },
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="widget-config-title"
      data-widget-config-dialog
    >
      <Card className="bg-surface w-full max-w-md p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 id="widget-config-title" className="text-base font-semibold text-fg">
            Configurar {def?.name ?? widget.type}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar configuración"
            className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
          >
            Cerrar
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="widget-size-select" className="text-xs font-medium text-fg">
              Tamaño
            </label>
            <select
              id="widget-size-select"
              value={size}
              onChange={(e) => setSize(e.target.value as WidgetSize)}
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-2 focus-visible:outline-accent"
            >
              {allowedSizes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-sm text-fg">
            <input
              type="checkbox"
              checked={showHeader}
              onChange={(e) => setShowHeader(e.target.checked)}
            />
            Mostrar cabecera en modo lectura
          </label>

          {widget.type === "clock" && (
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-sm text-fg">
                <input
                  type="checkbox"
                  checked={format24h}
                  onChange={(e) => setFormat24h(e.target.checked)}
                />
                Formato 24 horas
              </label>
              <label className="flex items-center gap-2 text-sm text-fg">
                <input
                  type="checkbox"
                  checked={showSeconds}
                  onChange={(e) => setShowSeconds(e.target.checked)}
                />
                Mostrar segundos
              </label>
              <label className="flex items-center gap-2 text-sm text-fg">
                <input
                  type="checkbox"
                  checked={showDate}
                  onChange={(e) => setShowDate(e.target.checked)}
                />
                Mostrar fecha
              </label>
              <div className="flex flex-col gap-1">
                <label htmlFor="clock-timezone-select" className="text-xs font-medium text-fg">
                  Zona horaria
                </label>
                <select
                  id="clock-timezone-select"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  data-clock-timezone-select
                  className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {CLOCK_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {widget.type === "quick-notes" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="quick-notes-title" className="text-xs font-medium text-fg">
                  Título
                </label>
                <input
                  id="quick-notes-title"
                  type="text"
                  maxLength={60}
                  required
                  value={notesTitle}
                  onChange={(e) => setNotesTitle(e.target.value)}
                  className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-2 focus-visible:outline-accent"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="quick-notes-placeholder" className="text-xs font-medium text-fg">
                  Texto de ayuda
                </label>
                <input
                  id="quick-notes-placeholder"
                  type="text"
                  maxLength={120}
                  value={notesPlaceholder}
                  onChange={(e) => setNotesPlaceholder(e.target.value)}
                  className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-2 focus-visible:outline-accent"
                />
              </div>
            </div>
          )}

          {widget.type === "quick-launcher" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="launcher-cols" className="text-xs font-medium text-fg">
                  Columnas (1-4)
                </label>
                <input
                  id="launcher-cols"
                  type="number"
                  min={1}
                  max={4}
                  value={launcherCols}
                  onChange={(e) => setLauncherCols(Number(e.target.value) || 2)}
                  className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg focus-visible:outline-2 focus-visible:outline-accent"
                />
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-fg">
                  Accesos ({launcherItems.length}/12)
                </span>
                {launcherItems.map((it, idx) => (
                  <div
                    key={`${it.href}-${idx}`}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate text-fg">
                      {it.label} ({it.href})
                    </span>
                    <button
                      type="button"
                      onClick={() => setLauncherItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded px-2 py-0.5 text-danger hover:bg-surface-subtle"
                    >
                      Quitar
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Etiqueta"
                    aria-label="Etiqueta del acceso"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    className="w-1/3 rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-fg"
                  />
                  <input
                    type="text"
                    placeholder="/ruta o https://..."
                    aria-label="Dirección del acceso"
                    value={newHref}
                    onChange={(e) => setNewHref(e.target.value)}
                    className="flex-1 rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-fg"
                  />
                  <Button type="button" variant="secondary" onClick={handleAddLauncherItem}>
                    Añadir
                  </Button>
                </div>
                {launcherError && (
                  <p
                    role="alert"
                    data-launcher-error
                    className="text-xs text-red-600 dark:text-red-400"
                  >
                    {launcherError}
                  </p>
                )}
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
