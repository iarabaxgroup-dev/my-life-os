"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { WidgetInstanceDto } from "@/modules/widgets/service";

interface ClockConfig {
  format24h: boolean;
  showSeconds: boolean;
  showDate: boolean;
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

function readClockConfig(raw: Record<string, unknown>): ClockConfig {
  return {
    format24h: typeof raw.format24h === "boolean" ? raw.format24h : true,
    showSeconds: typeof raw.showSeconds === "boolean" ? raw.showSeconds : false,
    showDate: typeof raw.showDate === "boolean" ? raw.showDate : true,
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
    return parsed.protocol === "http:" || parsed.protocol === "https:";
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
    const id = setInterval(() => setNow(new Date()), config.showSeconds ? 1000 : 30_000);
    return () => clearInterval(id);
  }, [config.showSeconds]);

  const timeText = now
    ? new Intl.DateTimeFormat("es-ES", {
        hour: "2-digit",
        minute: "2-digit",
        ...(config.showSeconds ? { second: "2-digit" } : {}),
        hour12: !config.format24h,
      }).format(now)
    : "--:--";

  const dateText = now
    ? new Intl.DateTimeFormat("es-ES", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(now)
    : "";

  return (
    <div className="flex h-full flex-col justify-center gap-1" data-widget-body="clock">
      <p className="text-2xl font-semibold tracking-tight text-fg tabular-nums" data-clock-time>
        {timeText}
      </p>
      {config.showDate && (
        <p className="text-xs capitalize text-muted" data-clock-date>
          {dateText || "Fecha local"}
        </p>
      )}
    </div>
  );
}

function QuickNotesWidgetBody({
  widgetId,
  config,
}: {
  widgetId: string;
  config: QuickNotesConfig;
}) {
  const [draft, setDraft] = useState("");
  return (
    <div className="flex h-full flex-col gap-2" data-widget-body="quick-notes">
      <label className="sr-only" htmlFor={`quick-note-${widgetId}`}>
        {config.title}
      </label>
      <textarea
        id={`quick-note-${widgetId}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={config.placeholder}
        className="h-full min-h-[4rem] w-full resize-none rounded-md border border-border/60 bg-surface-subtle/50 p-2 text-sm text-fg placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
      />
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
          "inline-flex items-center justify-center rounded-md border border-border/60 bg-surface-subtle/60 px-2.5 py-2 text-xs font-medium text-fg transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-accent truncate";
        if (isInternal) {
          return (
            <Link key={`${item.href}-${idx}`} href={item.href} className={linkClass}>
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
            className={linkClass}
          >
            {item.label}
          </a>
        );
      })}
    </div>
  );
}

export function WidgetBody({ widget }: { widget: WidgetInstanceDto }) {
  switch (widget.type) {
    case "clock":
      return <ClockWidgetBody config={readClockConfig(widget.config)} />;
    case "quick-notes":
      return (
        <QuickNotesWidgetBody widgetId={widget.id} config={readQuickNotesConfig(widget.config)} />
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
