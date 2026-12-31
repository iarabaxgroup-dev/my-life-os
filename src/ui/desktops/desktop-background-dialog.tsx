"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  DESKTOP_BACKGROUND_FITS,
  DESKTOP_BACKGROUND_POSITIONS,
  DESKTOP_BACKGROUND_PRESETS,
  MAX_BACKGROUND_DIM,
  type DesktopBackground,
  type DesktopBackgroundFit,
  type DesktopBackgroundPosition,
  type DesktopBackgroundPresetId,
} from "@/modules/desktops/background";
import { Button } from "@/ui/components";

export interface DesktopBackgroundDialogProps {
  spaceId: string;
  current: DesktopBackground;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (next: DesktopBackground) => void;
}

function fitLabel(fit: DesktopBackgroundFit): string {
  return fit === "contain" ? "Ajustar completo (contain)" : "Cubrir (cover)";
}

function positionLabel(pos: DesktopBackgroundPosition): string {
  switch (pos) {
    case "top":
      return "Arriba";
    case "bottom":
      return "Abajo";
    case "left":
      return "Izquierda";
    case "right":
      return "Derecha";
    case "center":
      return "Centro";
  }
}

/**
 * Diálogo para personalizar el fondo del escritorio (F2-06):
 * presets incluidos, color sólido, gradiente, imagen subida vía `/api/v1/files` (D-022),
 * oscurecimiento (dim) y encuadre (fit/position). Se monta solo cuando está abierto.
 */
export function DesktopBackgroundDialog({
  spaceId,
  current,
  saving,
  error,
  onCancel,
  onSave,
}: DesktopBackgroundDialogProps) {
  const [kind, setKind] = useState<DesktopBackground["kind"]>(current.kind);
  const [preset, setPreset] = useState<DesktopBackgroundPresetId>(
    current.kind === "preset" ? current.preset : "aurora",
  );
  const [color, setColor] = useState<string>(current.kind === "solid" ? current.color : "#0f172a");
  const [fromColor, setFromColor] = useState<string>(
    current.kind === "gradient" ? current.from : "#1e1b4b",
  );
  const [toColor, setToColor] = useState<string>(
    current.kind === "gradient" ? current.to : "#0f766e",
  );
  const [angle, setAngle] = useState<number>(current.kind === "gradient" ? current.angle : 135);
  const [fileId, setFileId] = useState<string>(current.kind === "image" ? current.fileId : "");
  const [fit, setFit] = useState<DesktopBackgroundFit>(
    current.kind === "image" ? current.fit : "cover",
  );
  const [position, setPosition] = useState<DesktopBackgroundPosition>(
    current.kind === "image" ? current.position : "center",
  );
  const [dim, setDim] = useState<number>(current.kind === "none" ? 0.2 : current.dim);
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("spaceId", spaceId);
      form.append("kind", "background");
      const res = await fetch("/api/v1/files", {
        method: "POST",
        headers: { "x-requested-with": "myos" },
        body: form,
      });
      const data = (await res.json().catch(() => null)) as {
        file?: { id?: string };
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.file?.id) {
        setLocalError(data?.error?.message ?? "No se pudo subir la imagen de fondo");
        return;
      }
      setFileId(data.file.id);
      setKind("image");
    } catch {
      setLocalError("Error de red al subir la imagen de fondo");
    } finally {
      setUploading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const clampedDim = Math.min(MAX_BACKGROUND_DIM, Math.max(0, Number(dim) || 0));

    if (kind === "none") {
      onSave({ kind: "none" });
      return;
    }
    if (kind === "preset") {
      onSave({ kind: "preset", preset, dim: clampedDim });
      return;
    }
    if (kind === "solid") {
      onSave({ kind: "solid", color, dim: clampedDim });
      return;
    }
    if (kind === "gradient") {
      onSave({
        kind: "gradient",
        from: fromColor,
        to: toColor,
        angle: Math.min(360, Math.max(0, Math.round(angle))),
        dim: clampedDim,
      });
      return;
    }
    if (!fileId) {
      setLocalError("Sube una imagen válida antes de guardar el fondo");
      return;
    }
    onSave({
      kind: "image",
      fileId,
      fit,
      position,
      dim: clampedDim,
    });
  }

  const displayedError = localError ?? error;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="desktop-bg-dialog-title"
      data-desktop-background-dialog
    >
      <div className="glass-surface glass-strong w-full max-w-lg rounded-2xl border border-border bg-surface p-6 text-fg shadow-xl">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 id="desktop-bg-dialog-title" className="text-base font-semibold">
            Fondo del escritorio
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar selector de fondo"
            className="rounded px-2 py-1 text-sm text-muted hover:bg-surface-subtle hover:text-fg"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-xs font-medium text-muted">Tipo de fondo</legend>
            {(
              [
                ["none", "Ninguno"],
                ["preset", "Predefinido"],
                ["solid", "Color sólido"],
                ["gradient", "Gradiente"],
                ["image", "Imagen"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setLocalError(null);
                  setKind(value);
                }}
                aria-pressed={kind === value}
                data-bg-kind-option={value}
                className={
                  kind === value
                    ? "rounded-lg border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-on-accent"
                    : "rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-subtle"
                }
              >
                {label}
              </button>
            ))}
          </fieldset>

          {kind === "preset" && (
            <div className="grid grid-cols-3 gap-2">
              {DESKTOP_BACKGROUND_PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPreset(item.id)}
                  aria-pressed={preset === item.id}
                  data-bg-preset={item.id}
                  className={
                    preset === item.id
                      ? "flex flex-col items-center gap-1 rounded-lg border-2 border-accent p-1.5 text-xs font-medium text-fg"
                      : "flex flex-col items-center gap-1 rounded-lg border border-border p-1.5 text-xs text-muted hover:text-fg"
                  }
                >
                  <span
                    aria-hidden="true"
                    className="h-10 w-full rounded"
                    style={{ backgroundImage: item.cssGradient }}
                  />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          )}

          {kind === "solid" && (
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Color de fondo</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  aria-label="Selector de color sólido"
                  className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent"
                />
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  aria-label="Color hexadecimal"
                  pattern="^#[0-9a-fA-F]{6}$"
                  className="w-24 rounded-md border border-border bg-bg px-2 py-1 text-sm text-fg"
                />
              </div>
            </label>
          )}

          {kind === "gradient" && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs">
                  <span>Color inicial</span>
                  <input
                    type="color"
                    value={fromColor}
                    onChange={(e) => setFromColor(e.target.value)}
                    aria-label="Color inicial del gradiente"
                    className="h-9 w-full cursor-pointer rounded border border-border bg-transparent"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span>Color final</span>
                  <input
                    type="color"
                    value={toColor}
                    onChange={(e) => setToColor(e.target.value)}
                    aria-label="Color final del gradiente"
                    className="h-9 w-full cursor-pointer rounded border border-border bg-transparent"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-xs">
                <span>Ángulo ({angle}°)</span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  value={angle}
                  onChange={(e) => setAngle(Number(e.target.value))}
                />
              </label>
            </div>
          )}

          {kind === "image" && (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span>Subir imagen (PNG, JPEG o WebP)</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleFileUpload(e)}
                  disabled={uploading || saving}
                  data-bg-file-input
                  className="text-xs text-fg"
                />
              </label>
              {uploading && (
                <p role="status" className="text-xs text-muted">
                  Subiendo imagen…
                </p>
              )}
              {fileId && !uploading && (
                <p className="text-xs text-muted" data-bg-uploaded-file={fileId}>
                  Imagen lista. Al usar foto de fondo se aplica tinte Strong en las tarjetas para
                  mantener contraste AA.
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs">
                  <span>Encuadre</span>
                  <select
                    value={fit}
                    onChange={(e) => setFit(e.target.value as DesktopBackgroundFit)}
                    className="rounded-md border border-border bg-bg px-2 py-1.5 text-sm text-fg"
                  >
                    {DESKTOP_BACKGROUND_FITS.map((f) => (
                      <option key={f} value={f}>
                        {fitLabel(f)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span>Posición</span>
                  <select
                    value={position}
                    onChange={(e) => setPosition(e.target.value as DesktopBackgroundPosition)}
                    className="rounded-md border border-border bg-bg px-2 py-1.5 text-sm text-fg"
                  >
                    {DESKTOP_BACKGROUND_POSITIONS.map((p) => (
                      <option key={p} value={p}>
                        {positionLabel(p)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {kind !== "none" && (
            <label className="flex flex-col gap-1 text-xs">
              <span>Oscurecimiento ({Math.round(dim * 100)} %)</span>
              <input
                type="range"
                min={0}
                max={MAX_BACKGROUND_DIM}
                step={0.05}
                value={dim}
                onChange={(e) => setDim(Number(e.target.value))}
                data-bg-dim-input
              />
            </label>
          )}

          {displayedError && (
            <p role="alert" className="text-xs text-danger" data-bg-dialog-error>
              {displayedError}
            </p>
          )}

          <div className="mt-1 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || uploading} data-bg-save>
              {saving ? "Guardando…" : "Guardar fondo"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
