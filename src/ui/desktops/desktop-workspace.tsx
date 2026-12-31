"use client";

import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import {
  isEditableTarget,
  resolveDesktopShortcutIndex,
  resolveSwipeDirection,
} from "@/modules/desktops/navigation";
import type { DesktopDto, DesktopWithWidgetsDto } from "@/modules/desktops/service";
import type { WidgetInstanceDto } from "@/modules/widgets/service";
import { isPhotoBackground } from "@/modules/desktops/background";
import { getWidgetDefinition } from "@/modules/widgets";
import { DesktopGridBoard } from "./desktop-grid-board";
import {
  DesktopTemplatesDialog,
  type DesktopCreatedFromTemplateResult,
  type DesktopTemplateAppliedResult,
} from "./desktop-templates-dialog";
import {
  DesktopSnapshotsDialog,
  type DesktopSnapshotRestoredResult,
} from "./desktop-snapshots-dialog";
import { WidgetCatalogDialog, type WidgetCatalogAddedResult } from "./widget-catalog-dialog";

export interface DesktopWorkspaceProps {
  initialDesktops: DesktopWithWidgetsDto[];
  initialDesktopId: string;
}

/**
 * Espacio interactivo de `/inicio` con navegación entre escritorios (F2-07):
 * - Barra de pestañas accesible (`role="tablist"`) + indicador de escritorio activo (`1 / N`).
 * - Atajos de teclado (`Alt+1..9`, `Alt+←`, `Alt+→`) desactivados en campos editables y diálogos.
 * - Deslizamiento horizontal en móvil (desactivado en modo edición para no competir con el arrastre).
 * - *Flush* garantizado del autoguardado pendiente antes de cambiar de escritorio.
 */
export function DesktopWorkspace({ initialDesktops, initialDesktopId }: DesktopWorkspaceProps) {
  const [items, setItems] = useState<DesktopWithWidgetsDto[]>(initialDesktops);
  const [activeId, setActiveId] = useState<string>(initialDesktopId);
  const [editMode, setEditMode] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [boardRevision, setBoardRevision] = useState(0);
  const [catalogFeedback, setCatalogFeedback] = useState<string | null>(null);

  const flushRef = useRef<(() => Promise<void>) | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.desktop.id === activeId),
  );
  const activeItem = items.at(activeIndex) ?? items[0];

  const registerFlush = useCallback((fn: (() => Promise<void>) | null) => {
    flushRef.current = fn;
  }, []);

  const handleOpenCatalog = useCallback(async () => {
    if (flushRef.current) {
      await flushRef.current();
    }
    setCatalogFeedback(null);
    setCatalogOpen(true);
  }, []);

  const handleOpenSnapshots = useCallback(async () => {
    if (flushRef.current) {
      await flushRef.current();
    }
    setCatalogFeedback(null);
    setSnapshotsOpen(true);
  }, []);

  const handleOpenTemplates = useCallback(async () => {
    if (flushRef.current) {
      await flushRef.current();
    }
    setCatalogFeedback(null);
    setTemplatesOpen(true);
  }, []);

  const handleTemplateApplied = useCallback((result: DesktopTemplateAppliedResult) => {
    setItems((prev) =>
      prev.map((entry) =>
        entry.desktop.id === result.desktop.id
          ? { desktop: result.desktop, widgets: result.widgets }
          : entry,
      ),
    );
    setBoardRevision((n) => n + 1);
    setCatalogFeedback(
      `Plantilla «${result.templateName}» aplicada a «${result.desktop.name}» (instantánea previa guardada).`,
    );
    setTemplatesOpen(false);
  }, []);

  const handleDesktopCreated = useCallback((result: DesktopCreatedFromTemplateResult) => {
    setItems((prev) => [...prev, { desktop: result.desktop, widgets: result.widgets }]);
    setActiveId(result.desktop.id);
    setBoardRevision((n) => n + 1);
    setCatalogFeedback(`Escritorio «${result.desktop.name}» creado.`);
    setTemplatesOpen(false);
  }, []);

  const handleSnapshotRestored = useCallback((result: DesktopSnapshotRestoredResult) => {
    setItems((prev) =>
      prev.map((entry) =>
        entry.desktop.id === result.desktop.id
          ? {
              desktop: result.desktop,
              widgets: result.widgets,
            }
          : entry,
      ),
    );
    setBoardRevision((n) => n + 1);
    setCatalogFeedback(`Escritorio «${result.desktop.name}» restaurado desde el historial.`);
    setSnapshotsOpen(false);
  }, []);

  const handleWidgetAdded = useCallback((result: WidgetCatalogAddedResult) => {
    setItems((prev) =>
      prev.map((entry) =>
        entry.desktop.id === result.targetDesktopId
          ? {
              desktop: { ...entry.desktop, layoutVersion: result.layoutVersion },
              widgets: [...entry.widgets, result.widget],
            }
          : entry,
      ),
    );
    if (result.targetDesktopId === activeIdRef.current) {
      setBoardRevision((n) => n + 1);
    }
    const defName = getWidgetDefinition(result.widget.type)?.name ?? result.widget.type;
    const targetName =
      itemsRef.current.find((entry) => entry.desktop.id === result.targetDesktopId)?.desktop.name ??
      "escritorio";
    setCatalogFeedback(`«${defName}» añadido a «${targetName}».`);
    setCatalogOpen(false);
  }, []);

  const handleDesktopStateChange = useCallback(
    (nextDesktop: DesktopDto, nextWidgets: WidgetInstanceDto[]) => {
      setItems((prev) => {
        const idx = prev.findIndex((it) => it.desktop.id === nextDesktop.id);
        if (idx === -1) return prev;
        const current = prev.at(idx);
        if (
          current &&
          current.desktop.layoutVersion === nextDesktop.layoutVersion &&
          current.desktop.background === nextDesktop.background &&
          current.widgets === nextWidgets
        ) {
          return prev;
        }
        const copy = [...prev];
        copy.splice(idx, 1, { desktop: nextDesktop, widgets: nextWidgets });
        return copy;
      });
    },
    [],
  );

  const switchToIndex = useCallback(async (targetIndex: number) => {
    const list = itemsRef.current;
    const target = list.at(targetIndex);
    if (!target || target.desktop.id === activeIdRef.current) return;

    setSwitching(true);
    try {
      if (flushRef.current) {
        await flushRef.current();
      }
      setEditMode(false);
      setActiveId(target.desktop.id);
    } finally {
      setSwitching(false);
    }
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      const list = itemsRef.current;
      const currentIdx = Math.max(
        0,
        list.findIndex((item) => item.desktop.id === activeIdRef.current),
      );
      const nextIdx = resolveDesktopShortcutIndex(e, currentIdx, list.length);
      if (nextIdx === null) return;
      e.preventDefault();
      void switchToIndex(nextIdx);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [switchToIndex]);

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    if (editMode || items.length <= 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || editMode || items.length <= 1) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dir = resolveSwipeDirection(touch.clientX - start.x, touch.clientY - start.y, editMode);
    if (dir === 0) return;
    const nextIdx = (activeIndex + dir + items.length) % items.length;
    void switchToIndex(nextIdx);
  }

  if (!activeItem) return null;

  return (
    <div
      className="flex min-w-0 flex-col gap-4"
      data-desktop-workspace
      data-active-desktop-id={activeItem.desktop.id}
      data-active-desktop-index={activeIndex}
      data-edit-mode={editMode ? "true" : "false"}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2"
        data-desktop-nav
      >
        <div
          role="tablist"
          aria-label="Escritorios"
          className="flex max-w-full flex-wrap items-center gap-1.5"
        >
          {items.map((item, idx) => {
            const isActive = item.desktop.id === activeItem.desktop.id;
            return (
              <button
                key={item.desktop.id}
                type="button"
                role="tab"
                id={`desktop-tab-${item.desktop.id}`}
                aria-selected={isActive}
                aria-controls={`desktop-panel-${item.desktop.id}`}
                disabled={switching}
                onClick={() => void switchToIndex(idx)}
                data-desktop-tab={item.desktop.id}
                data-desktop-index={idx}
                data-desktop-active={isActive ? "true" : "false"}
                className={
                  isActive
                    ? "rounded-lg border border-accent bg-accent px-3 py-1.5 text-sm font-medium text-on-accent"
                    : "rounded-lg border border-border/60 bg-surface px-3 py-1.5 text-sm font-medium text-fg hover:bg-surface-subtle"
                }
              >
                {item.desktop.name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <button
            type="button"
            disabled={switching}
            onClick={() => void handleOpenCatalog()}
            data-open-widget-catalog
            className="rounded-lg border border-accent/70 bg-surface px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-subtle"
          >
            + Añadir widget
          </button>
          <button
            type="button"
            disabled={switching}
            onClick={() => void handleOpenTemplates()}
            data-open-templates
            className="rounded-lg border border-border/60 bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-subtle"
          >
            Plantillas
          </button>
          <button
            type="button"
            disabled={switching}
            onClick={() => void handleOpenSnapshots()}
            data-open-snapshots
            className="rounded-lg border border-border/60 bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-subtle"
          >
            Historial
          </button>
          <span data-desktop-indicator aria-live="polite">
            {activeIndex + 1} / {items.length} · {activeItem.desktop.name}
          </span>
          {items.length > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={switching}
                onClick={() => void switchToIndex((activeIndex - 1 + items.length) % items.length)}
                aria-label="Escritorio anterior"
                data-desktop-prev
                className="rounded-md border border-border/60 bg-surface px-2 py-1 text-xs font-medium text-fg hover:bg-surface-subtle"
              >
                ←
              </button>
              <button
                type="button"
                disabled={switching}
                onClick={() => void switchToIndex((activeIndex + 1) % items.length)}
                aria-label="Escritorio siguiente"
                data-desktop-next
                className="rounded-md border border-border/60 bg-surface px-2 py-1 text-xs font-medium text-fg hover:bg-surface-subtle"
              >
                →
              </button>
            </div>
          )}
        </div>
      </div>

      {catalogFeedback && (
        <p
          role="status"
          aria-live="polite"
          data-catalog-feedback
          className="rounded-lg border border-border/60 bg-surface px-3 py-1.5 text-xs text-fg"
        >
          {catalogFeedback}
        </p>
      )}

      <div
        role="tabpanel"
        id={`desktop-panel-${activeItem.desktop.id}`}
        aria-labelledby={`desktop-tab-${activeItem.desktop.id}`}
        className="min-w-0"
      >
        <DesktopGridBoard
          key={`${activeItem.desktop.id}-${boardRevision}`}
          desktop={activeItem.desktop}
          initialWidgets={activeItem.widgets}
          registerFlush={registerFlush}
          onEditModeChange={setEditMode}
          onDesktopStateChange={handleDesktopStateChange}
        />
      </div>

      {templatesOpen && (
        <DesktopTemplatesDialog
          activeDesktopId={activeItem.desktop.id}
          activeDesktopName={activeItem.desktop.name}
          onClose={() => setTemplatesOpen(false)}
          onApplied={handleTemplateApplied}
          onDesktopCreated={handleDesktopCreated}
        />
      )}

      {snapshotsOpen && (
        <DesktopSnapshotsDialog
          desktopId={activeItem.desktop.id}
          desktopName={activeItem.desktop.name}
          onClose={() => setSnapshotsOpen(false)}
          onRestored={handleSnapshotRestored}
        />
      )}

      {catalogOpen && (
        <WidgetCatalogDialog
          desktops={items.map((entry) => entry.desktop)}
          activeDesktopId={activeItem.desktop.id}
          overPhoto={isPhotoBackground(activeItem.desktop.background)}
          onClose={() => setCatalogOpen(false)}
          onAdded={handleWidgetAdded}
        />
      )}
    </div>
  );
}
