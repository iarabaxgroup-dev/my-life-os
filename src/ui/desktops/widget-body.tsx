"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { NoteDto } from "@/modules/notes";
import type { WidgetInstanceDto } from "@/modules/widgets/service";

const MUTATION_HEADERS: HeadersInit = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

interface ClockConfig {
  format24h: boolean;
  showSeconds: boolean;
  showDate: boolean;
  timezone: string;
}

interface QuickNotesConfig {
  title: string;
  placeholder: string;
}

interface QuickLauncherItem {
  label: string;
  href: string;
}

interface QuickLauncherConfig {
  columns: number;
  items: QuickLauncherItem[];
}

function safeTimeZone(raw: unknown): string {
  if (typeof raw === "string" && raw.trim().length > 0 && raw.length <= 64) {
    try {
      new Intl.DateTimeFormat("es-ES", { timeZone: raw.trim() });
      return raw.trim();
    } catch {
      return "Europe/Madrid";
    }
  }
  return "Europe/Madrid";
}

function readClockConfig(raw: Record<string, unknown>): ClockConfig {
  return {
    format24h: typeof raw.format24h === "boolean" ? raw.format24h : true,
    showSeconds: typeof raw.showSeconds === "boolean" ? raw.showSeconds : false,
    showDate: typeof raw.showDate === "boolean" ? raw.showDate : true,
    timezone: safeTimeZone(raw.timezone),
  };
}

function readQuickNotesConfig(raw: Record<string, unknown>): QuickNotesConfig {
  return {
    title: typeof raw.title === "string" && raw.title.length > 0 ? raw.title : "Notas rápidas",
    placeholder: typeof raw.placeholder === "string" ? raw.placeholder : "Escribe una nota rápida…",
  };
}

/** Defensa en profundidad en cliente (CR80-2): solo rutas internas seguras o http(s). */
export function isSafeLauncherHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.startsWith("/\\");
  }
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

function readQuickLauncherConfig(raw: Record<string, unknown>): QuickLauncherConfig {
  const columns =
    typeof raw.columns === "number" && raw.columns >= 1 && raw.columns <= 4 ? raw.columns : 2;
  const items: QuickLauncherItem[] = [];
  if (Array.isArray(raw.items)) {
    for (const entry of raw.items) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as { label?: unknown }).label === "string" &&
        typeof (entry as { href?: unknown }).href === "string"
      ) {
        const href = (entry as { href: string }).href.trim();
        if (isSafeLauncherHref(href)) {
          items.push({
            label: (entry as { label: string }).label,
            href,
          });
        }
      }
    }
  }
  return { columns, items };
}

function ClockWidgetBody({ config }: { config: ClockConfig }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), config.showSeconds ? 1000 : 15_000);
    return () => clearInterval(id);
  }, [config.showSeconds]);

  const timeText = now
    ? new Intl.DateTimeFormat("es-ES", {
        timeZone: config.timezone,
        hour: "2-digit",
        minute: "2-digit",
        ...(config.showSeconds ? { second: "2-digit" } : {}),
        hour12: !config.format24h,
      }).format(now)
    : "--:--";

  const dateText = now
    ? new Intl.DateTimeFormat("es-ES", {
        timeZone: config.timezone,
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(now)
    : "";

  return (
    <div
      className="flex h-full flex-col justify-center gap-1"
      data-widget-body="clock"
      data-clock-timezone={config.timezone}
      data-clock-format={config.format24h ? "24h" : "12h"}
    >
      <p className="text-2xl font-semibold tracking-tight text-fg tabular-nums" data-clock-time>
        {timeText}
      </p>
      {config.showDate && (
        <p className="text-xs capitalize text-muted" data-clock-date>
          {dateText || "Fecha local"}
        </p>
      )}
      <p className="text-[11px] text-muted" data-clock-tz-label>
        {config.timezone}
      </p>
    </div>
  );
}

function QuickNotesWidgetBody({
  widgetId,
  config,
  preview,
}: {
  widgetId: string;
  config: QuickNotesConfig;
  preview: boolean;
}) {
  const [notes, setNotes] = useState<NoteDto[]>([]);
  const [loading, setLoading] = useState(!preview);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");

  const loadNotes = useCallback(async () => {
    if (preview) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/notes", { method: "GET", cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        notes?: NoteDto[];
        error?: { message?: string };
      } | null;
      if (!res.ok || !Array.isArray(data?.notes)) {
        setError(data?.error?.message ?? "No se pudieron cargar las notas");
        return;
      }
      setNotes(data.notes);
    } catch {
      setError("Error de red al cargar notas");
    } finally {
      setLoading(false);
    }
  }, [preview]);

  useEffect(() => {
    if (!preview) {
      void loadNotes();
    }
  }, [preview, loadNotes]);

  if (preview) {
    return (
      <div className="flex h-full flex-col gap-2" data-widget-body="quick-notes">
        <p className="text-xs text-muted">{config.placeholder}</p>
      </div>
    );
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/notes", {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({ content: text }),
      });
      const data = (await res.json().catch(() => null)) as {
        note?: NoteDto;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.note) {
        setError(data?.error?.message ?? "No se pudo guardar la nota");
        return;
      }
      setDraft("");
      await loadNotes();
    } catch {
      setError("Error de red al guardar la nota");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTogglePin(note: NoteDto) {
    setError(null);
    try {
      const res = await fetch(`/api/v1/notes/${encodeURIComponent(note.id)}`, {
        method: "PATCH",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({ pinned: !note.pinned }),
      });
      if (!res.ok) {
        setError("No se pudo actualizar la nota");
        return;
      }
      await loadNotes();
    } catch {
      setError("Error de red al actualizar la nota");
    }
  }

  async function handleSaveEdit(noteId: string) {
    const text = editContent.trim();
    if (!text) return;
    setError(null);
    try {
      const res = await fetch(`/api/v1/notes/${encodeURIComponent(noteId)}`, {
        method: "PATCH",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({ content: text }),
      });
      if (!res.ok) {
        setError("No se pudo guardar la edición");
        return;
      }
      setEditingId(null);
      setEditContent("");
      await loadNotes();
    } catch {
      setError("Error de red al editar la nota");
    }
  }

  async function handleDelete(noteId: string) {
    setError(null);
    try {
      const res = await fetch(`/api/v1/notes/${encodeURIComponent(noteId)}`, {
        method: "DELETE",
        headers: MUTATION_HEADERS,
      });
      if (!res.ok) {
        setError("No se pudo eliminar la nota");
        return;
      }
      await loadNotes();
    } catch {
      setError("Error de red al eliminar la nota");
    }
  }

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden" data-widget-body="quick-notes">
      <form onSubmit={(e) => void handleCreate(e)} className="flex gap-1.5">
        <label className="sr-only" htmlFor={`quick-note-${widgetId}`}>
          {config.title}
        </label>
        <textarea
          id={`quick-note-${widgetId}`}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={config.placeholder}
          data-quick-note-input
          className="min-h-[2rem] min-w-0 flex-1 resize-none rounded-md border border-border/60 bg-surface px-2.5 py-1.5 text-xs text-fg placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
        />
        <button
          type="submit"
          disabled={submitting || draft.trim().length === 0}
          data-quick-note-submit
          className="rounded-md border border-border/60 bg-surface px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-surface-subtle disabled:opacity-50"
        >
          {submitting ? "…" : "Guardar"}
        </button>
      </form>

      {error && (
        <p role="alert" className="text-[11px] font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5" data-quick-notes-list>
        {loading ? (
          <p className="text-xs text-muted">Cargando notas…</p>
        ) : notes.length === 0 ? (
          <p className="text-xs text-muted">Sin notas rápidas todavía.</p>
        ) : (
          notes.map((note) => (
            <div
              key={note.id}
              data-note-item={note.id}
              data-note-pinned={note.pinned ? "true" : "false"}
              className="flex flex-col gap-1 rounded-md border border-border/60 bg-surface px-2.5 py-1.5 text-xs"
            >
              {editingId === note.id ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    aria-label="Editar nota"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    data-note-edit-input
                    className="min-w-0 flex-1 rounded border border-border bg-surface px-2 py-1 text-xs text-fg"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveEdit(note.id)}
                    data-note-edit-save
                    className="rounded border border-border px-2 py-1 text-[11px] font-medium text-fg hover:bg-surface-subtle"
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setEditContent("");
                    }}
                    className="rounded px-1.5 py-1 text-[11px] text-muted hover:text-fg"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 break-words text-fg" data-note-content>
                    {note.pinned && (
                      <span className="mr-1 rounded border border-border/60 bg-surface-subtle px-1 py-0.5 text-[10px] font-semibold text-fg">
                        Fijada
                      </span>
                    )}
                    {note.title ? `${note.title}: ` : ""}
                    {note.content}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(note)}
                      aria-label={note.pinned ? "Desfijar nota" : "Fijar nota"}
                      data-note-pin={note.id}
                      className="rounded px-1.5 py-0.5 text-[11px] text-fg hover:bg-surface-subtle"
                    >
                      {note.pinned ? "Desfijar" : "Fijar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(note.id);
                        setEditContent(note.content);
                      }}
                      aria-label="Editar nota"
                      data-note-edit={note.id}
                      className="rounded px-1.5 py-0.5 text-[11px] text-fg hover:bg-surface-subtle"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(note.id)}
                      aria-label="Eliminar nota"
                      data-note-delete={note.id}
                      className="rounded px-1.5 py-0.5 text-[11px] text-fg hover:bg-surface-subtle"
                    >
                      Borrar
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function QuickLauncherWidgetBody({ config }: { config: QuickLauncherConfig }) {
  const gridClass =
    config.columns === 1
      ? "grid-cols-1"
      : config.columns === 3
        ? "grid-cols-3"
        : config.columns === 4
          ? "grid-cols-4"
          : "grid-cols-2";

  if (config.items.length === 0) {
    return (
      <p className="text-xs text-muted" data-widget-body="quick-launcher">
        Sin accesos configurados todavía. Usa «Configurar» en modo edición para añadir enlaces.
      </p>
    );
  }

  return (
    <div className={`grid gap-2 ${gridClass}`} data-widget-body="quick-launcher">
      {config.items.map((item, idx) => {
        const isInternal = item.href.startsWith("/") && !item.href.startsWith("//");
        const linkClass =
          "inline-flex items-center justify-center rounded-md border border-border/60 bg-surface px-2.5 py-2 text-xs font-medium text-fg hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-accent truncate";
        if (isInternal) {
          return (
            <Link
              key={`${item.href}-${idx}`}
              href={item.href}
              data-launcher-link="internal"
              className={linkClass}
            >
              {item.label}
            </Link>
          );
        }
        return (
          <a
            key={`${item.href}-${idx}`}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            data-launcher-link="external"
            className={linkClass}
          >
            {item.label}
          </a>
        );
      })}
    </div>
  );
}

export function WidgetBody({
  widget,
  preview = false,
}: {
  widget: WidgetInstanceDto;
  preview?: boolean;
}) {
  switch (widget.type) {
    case "clock":
      return <ClockWidgetBody config={readClockConfig(widget.config)} />;
    case "quick-notes":
      return (
        <QuickNotesWidgetBody
          widgetId={widget.id}
          config={readQuickNotesConfig(widget.config)}
          preview={preview}
        />
      );
    case "quick-launcher":
      return <QuickLauncherWidgetBody config={readQuickLauncherConfig(widget.config)} />;
    default:
      return <p className="text-xs text-muted">Widget «{widget.type}» sin vista previa.</p>;
  }
}

export function widgetDisplayTitle(widget: WidgetInstanceDto, fallbackName: string): string {
  if (widget.type === "quick-notes") {
    const title = widget.config.title;
    if (typeof title === "string" && title.trim().length > 0) return title.trim();
  }
  return fallbackName;
}
