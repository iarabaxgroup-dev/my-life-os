"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  getSnapshotReasonLabel,
  MAX_DESKTOP_SNAPSHOTS,
  type DesktopDto,
  type DesktopSnapshotSummaryDto,
} from "@/modules/desktops";
import type { WidgetInstanceDto } from "@/modules/widgets";
import { Button } from "@/ui/components";

export interface DesktopSnapshotRestoredResult {
  desktop: DesktopDto;
  widgets: WidgetInstanceDto[];
  layoutVersion: number;
}

export interface DesktopSnapshotsDialogProps {
  desktopId: string;
  desktopName: string;
  onClose: () => void;
  onRestored: (result: DesktopSnapshotRestoredResult) => void;
}

const MUTATION_HEADERS: HeadersInit = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

function formatSnapshotDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(date);
}

/**
 * Diálogo accesible de historial e instantáneas de escritorio (F2-09):
 * crea instantáneas manuales, lista hasta 20 versiones guardadas y restaura
 * exactamente una instantánea previa creando copia de seguridad `pre_restore`.
 */
export function DesktopSnapshotsDialog({
  desktopId,
  desktopName,
  onClose,
  onRestored,
}: DesktopSnapshotsDialogProps) {
  const [snapshots, setSnapshots] = useState<DesktopSnapshotSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState("");
  const [creating, setCreating] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSnapshots = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/desktops/${encodeURIComponent(desktopId)}/snapshots`, {
        method: "GET",
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as {
        snapshots?: DesktopSnapshotSummaryDto[];
        error?: { message?: string };
      } | null;
      if (!res.ok || !Array.isArray(data?.snapshots)) {
        setError(data?.error?.message ?? "No se pudo cargar el historial de instantáneas");
        return;
      }
      setSnapshots(data.snapshots);
    } catch {
      setError("Error de red al cargar el historial de instantáneas");
    } finally {
      setLoading(false);
    }
  }, [desktopId]);

  useEffect(() => {
    void loadSnapshots();
  }, [loadSnapshots]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const trimmed = label.trim();
      const body = trimmed.length > 0 ? { reason: "manual", label: trimmed } : { reason: "manual" };
      const res = await fetch(`/api/v1/desktops/${encodeURIComponent(desktopId)}/snapshots`, {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as {
        snapshot?: DesktopSnapshotSummaryDto;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.snapshot) {
        setError(data?.error?.message ?? "No se pudo guardar la instantánea");
        return;
      }
      setLabel("");
      await loadSnapshots();
    } catch {
      setError("Error de red al guardar la instantánea");
    } finally {
      setCreating(false);
    }
  }

  async function handleRestore(snapshotId: string) {
    setRestoringId(snapshotId);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/desktops/${encodeURIComponent(desktopId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
        {
          method: "POST",
          headers: MUTATION_HEADERS,
          body: JSON.stringify({}),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        desktop?: DesktopDto;
        widgets?: WidgetInstanceDto[];
        layoutVersion?: number;
        error?: { message?: string };
      } | null;
      if (
        !res.ok ||
        !data?.desktop ||
        !Array.isArray(data.widgets) ||
        typeof data.layoutVersion !== "number"
      ) {
        setError(data?.error?.message ?? "No se pudo restaurar la instantánea");
        return;
      }
      onRestored({
        desktop: data.desktop,
        widgets: data.widgets,
        layoutVersion: data.layoutVersion,
      });
    } catch {
      setError("Error de red al restaurar la instantánea");
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="desktop-snapshots-title"
      data-snapshots-dialog
    >
      <div className="bg-surface flex max-h-[90vh] w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-2xl border border-border/60 p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="desktop-snapshots-title" className="text-lg font-semibold text-fg">
              Historial de «{desktopName}»
            </h2>
            <p className="text-xs text-muted">
              Se conservan hasta {MAX_DESKTOP_SNAPSHOTS} instantáneas por escritorio. Al restaurar
              se guarda primero una copia del estado actual.
            </p>
          </div>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
        </div>

        <form onSubmit={(e) => void handleCreate(e)} className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="snapshot-label-input" className="sr-only">
            Etiqueta opcional de la instantánea
          </label>
          <input
            id="snapshot-label-input"
            type="text"
            maxLength={80}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Etiqueta opcional (p. ej. Antes de reorganizar)…"
            data-snapshot-label-input
            className="w-full rounded-lg border border-border/70 bg-surface px-3 py-2 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={creating || restoringId !== null}
            data-snapshot-create
          >
            {creating ? "Guardando…" : "Guardar instantánea"}
          </Button>
        </form>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-2" data-snapshots-list>
          {loading ? (
            <p className="text-sm text-muted">Cargando historial…</p>
          ) : snapshots.length === 0 ? (
            <p
              className="rounded-xl border border-border/50 bg-surface-subtle/60 p-4 text-sm text-muted"
              data-snapshots-empty
            >
              Todavía no hay instantáneas guardadas para este escritorio.
            </p>
          ) : (
            snapshots.map((snap) => (
              <div
                key={snap.id}
                data-snapshot-item={snap.id}
                data-snapshot-reason={snap.reason}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface-subtle/40 p-3"
              >
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-fg">
                      {snap.label ?? snap.desktopName}
                    </span>
                    <span className="rounded-md border border-border/60 bg-surface px-2 py-0.5 text-[11px] font-medium text-fg">
                      {getSnapshotReasonLabel(snap.reason)}
                    </span>
                  </div>
                  <p className="text-xs text-muted">
                    {formatSnapshotDate(snap.createdAt)} · {snap.widgetCount}{" "}
                    {snap.widgetCount === 1 ? "widget" : "widgets"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={restoringId !== null || creating}
                  onClick={() => void handleRestore(snap.id)}
                  data-snapshot-restore={snap.id}
                >
                  {restoringId === snap.id ? "Restaurando…" : "Restaurar"}
                </Button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
