"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { DesktopDto, DesktopTemplateDto } from "@/modules/desktops";
import type { WidgetInstanceDto } from "@/modules/widgets";
import { Button } from "@/ui/components";

export interface DesktopTemplateAppliedResult {
  desktop: DesktopDto;
  widgets: WidgetInstanceDto[];
  layoutVersion: number;
  templateName: string;
}

export interface DesktopCreatedFromTemplateResult {
  desktop: DesktopDto;
  widgets: WidgetInstanceDto[];
}

export interface DesktopTemplatesDialogProps {
  activeDesktopId: string;
  activeDesktopName: string;
  onClose: () => void;
  onApplied: (result: DesktopTemplateAppliedResult) => void;
  onDesktopCreated: (result: DesktopCreatedFromTemplateResult) => void;
}

const MUTATION_HEADERS: HeadersInit = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

/**
 * Diálogo accesible de plantillas de escritorio (F2-10):
 * - Guardar el escritorio activo como plantilla propia
 * - Aplicar plantillas de sistema o propias al escritorio activo (con instantánea previa automática)
 * - Crear un nuevo escritorio desde una plantilla o desde cero
 * - Eliminar plantillas propias (nunca las de sistema)
 */
export function DesktopTemplatesDialog({
  activeDesktopId,
  activeDesktopName,
  onClose,
  onApplied,
  onDesktopCreated,
}: DesktopTemplatesDialogProps) {
  const [templates, setTemplates] = useState<DesktopTemplateDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [saveName, setSaveName] = useState("");
  const [saveDesc, setSaveDesc] = useState("");
  const [saving, setSaving] = useState(false);

  const [newDesktopName, setNewDesktopName] = useState("");
  const [newDesktopSource, setNewDesktopSource] = useState<string>("scratch");
  const [creatingDesktop, setCreatingDesktop] = useState(false);

  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/templates", { method: "GET", cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        templates?: DesktopTemplateDto[];
        error?: { message?: string };
      } | null;
      if (!res.ok || !Array.isArray(data?.templates)) {
        setError(data?.error?.message ?? "No se pudieron cargar las plantillas");
        return;
      }
      setTemplates(data.templates);
    } catch {
      setError("Error de red al cargar las plantillas");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSaveAsTemplate(e: FormEvent) {
    e.preventDefault();
    const name = saveName.trim();
    if (!name) return;
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        name,
        sourceDesktopId: activeDesktopId,
      };
      const desc = saveDesc.trim();
      if (desc.length > 0) payload.description = desc;

      const res = await fetch("/api/v1/templates", {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        template?: DesktopTemplateDto;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.template) {
        setError(data?.error?.message ?? "No se pudo guardar la plantilla");
        return;
      }
      setSaveName("");
      setSaveDesc("");
      await loadTemplates();
    } catch {
      setError("Error de red al guardar la plantilla");
    } finally {
      setSaving(false);
    }
  }

  async function handleApply(tpl: DesktopTemplateDto) {
    setApplyingId(tpl.id);
    setError(null);
    try {
      const res = await fetch(`/api/v1/templates/${encodeURIComponent(tpl.id)}/apply`, {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({ desktopId: activeDesktopId }),
      });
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
        setError(data?.error?.message ?? "No se pudo aplicar la plantilla");
        return;
      }
      onApplied({
        desktop: data.desktop,
        widgets: data.widgets,
        layoutVersion: data.layoutVersion,
        templateName: tpl.name,
      });
    } catch {
      setError("Error de red al aplicar la plantilla");
    } finally {
      setApplyingId(null);
    }
  }

  async function handleDelete(templateId: string) {
    setDeletingId(templateId);
    setError(null);
    try {
      const res = await fetch(`/api/v1/templates/${encodeURIComponent(templateId)}`, {
        method: "DELETE",
        headers: MUTATION_HEADERS,
      });
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        setError(data?.error?.message ?? "No se pudo eliminar la plantilla");
        return;
      }
      await loadTemplates();
    } catch {
      setError("Error de red al eliminar la plantilla");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCreateDesktop(e: FormEvent) {
    e.preventDefault();
    const name = newDesktopName.trim();
    if (!name) return;
    setCreatingDesktop(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { name };
      if (newDesktopSource !== "scratch") {
        body.templateId = newDesktopSource;
      }
      const res = await fetch("/api/v1/desktops", {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as {
        desktop?: DesktopDto;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.desktop) {
        setError(data?.error?.message ?? "No se pudo crear el escritorio");
        return;
      }
      // Cargar widgets iniciales del escritorio recién creado
      const wRes = await fetch(`/api/v1/desktops/${encodeURIComponent(data.desktop.id)}/widgets`, {
        method: "GET",
        cache: "no-store",
      });
      const wData = (await wRes.json().catch(() => null)) as {
        widgets?: WidgetInstanceDto[];
      } | null;
      onDesktopCreated({
        desktop: data.desktop,
        widgets: Array.isArray(wData?.widgets) ? wData.widgets : [],
      });
    } catch {
      setError("Error de red al crear el escritorio");
    } finally {
      setCreatingDesktop(false);
    }
  }

  const busy = saving || creatingDesktop || applyingId !== null || deletingId !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="desktop-templates-title"
      data-templates-dialog
    >
      <div className="bg-surface flex max-h-[90vh] w-full max-w-3xl flex-col gap-4 overflow-y-auto rounded-2xl border border-border/60 p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="desktop-templates-title" className="text-lg font-semibold text-fg">
              Plantillas de escritorio
            </h2>
            <p className="text-xs text-muted">
              Guarda «{activeDesktopName}» como plantilla, aplica una plantilla (crea instantánea
              previa) o crea un escritorio nuevo desde plantilla o desde cero.
            </p>
          </div>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <form
            onSubmit={(e) => void handleSaveAsTemplate(e)}
            className="flex flex-col gap-2 rounded-xl border border-border/60 bg-surface-subtle/40 p-3"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wide text-fg">
              Guardar «{activeDesktopName}» como plantilla
            </h3>
            <label htmlFor="template-save-name" className="sr-only">
              Nombre de la nueva plantilla
            </label>
            <input
              id="template-save-name"
              type="text"
              required
              maxLength={60}
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="Nombre de la plantilla…"
              data-template-save-name
              className="rounded-lg border border-border/70 bg-surface px-3 py-1.5 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
            <label htmlFor="template-save-desc" className="sr-only">
              Descripción opcional
            </label>
            <input
              id="template-save-desc"
              type="text"
              maxLength={200}
              value={saveDesc}
              onChange={(e) => setSaveDesc(e.target.value)}
              placeholder="Descripción opcional…"
              data-template-save-desc
              className="rounded-lg border border-border/70 bg-surface px-3 py-1.5 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={busy || saveName.trim().length === 0}
              data-template-save-submit
            >
              {saving ? "Guardando…" : "Guardar como plantilla"}
            </Button>
          </form>

          <form
            onSubmit={(e) => void handleCreateDesktop(e)}
            className="flex flex-col gap-2 rounded-xl border border-border/60 bg-surface-subtle/40 p-3"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wide text-fg">
              Nuevo escritorio (plantilla o desde cero)
            </h3>
            <label htmlFor="new-desktop-name" className="sr-only">
              Nombre del nuevo escritorio
            </label>
            <input
              id="new-desktop-name"
              type="text"
              required
              maxLength={60}
              value={newDesktopName}
              onChange={(e) => setNewDesktopName(e.target.value)}
              placeholder="Nombre del escritorio…"
              data-new-desktop-name
              className="rounded-lg border border-border/70 bg-surface px-3 py-1.5 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
            <label htmlFor="new-desktop-source" className="sr-only">
              Origen del escritorio
            </label>
            <select
              id="new-desktop-source"
              value={newDesktopSource}
              onChange={(e) => setNewDesktopSource(e.target.value)}
              data-new-desktop-source
              className="rounded-lg border border-border/70 bg-surface px-3 py-1.5 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="scratch">Desde cero (vacío)</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  Plantilla: {t.name}
                  {t.isSystem ? " (Sistema)" : ""}
                </option>
              ))}
            </select>
            <Button
              type="submit"
              variant="secondary"
              disabled={busy || newDesktopName.trim().length === 0}
              data-new-desktop-create
            >
              {creatingDesktop ? "Creando…" : "Crear escritorio"}
            </Button>
          </form>
        </div>

        <div className="flex flex-col gap-2" data-templates-list>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Plantillas disponibles
          </h3>
          {loading ? (
            <p className="text-sm text-muted">Cargando plantillas…</p>
          ) : (
            templates.map((tpl) => (
              <div
                key={tpl.id}
                data-template-item={tpl.id}
                data-template-slug={tpl.slug ?? ""}
                data-template-system={tpl.isSystem ? "true" : "false"}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface-subtle/40 p-3"
              >
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-fg">{tpl.name}</span>
                    <span className="rounded-md border border-border/60 bg-surface px-2 py-0.5 text-[11px] font-medium text-fg">
                      {tpl.isSystem ? "Sistema" : "Propia"}
                    </span>
                  </div>
                  {tpl.description && <p className="text-xs text-muted">{tpl.description}</p>}
                  <p className="text-[11px] text-muted">
                    {tpl.widgetCount} {tpl.widgetCount === 1 ? "widget" : "widgets"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleApply(tpl)}
                    data-template-apply={tpl.id}
                  >
                    {applyingId === tpl.id ? "Aplicando…" : `Aplicar a «${activeDesktopName}»`}
                  </Button>
                  {!tpl.isSystem && (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void handleDelete(tpl.id)}
                      data-template-delete={tpl.id}
                    >
                      {deletingId === tpl.id ? "Eliminando…" : "Eliminar"}
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
