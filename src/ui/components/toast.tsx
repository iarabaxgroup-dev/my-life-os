"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { cn } from "./cn";

export type ToastTone = "info" | "success" | "error";
interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}
interface ToastApi {
  toast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
const DURATION_MS = 5000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const id = Date.now() + Math.random();
      setItems((xs) => [...xs, { id, message, tone }]);
      setTimeout(() => dismiss(id), DURATION_MS);
    },
    [dismiss],
  );
  const api = useMemo(() => ({ toast }), [toast]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Regiones vivas siempre montadas: errores en role=alert (assertive), el resto en status. */}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2">
        <div role="alert" aria-live="assertive" className="flex flex-col gap-2">
          {items
            .filter((t) => t.tone === "error")
            .map((t) => (
              <div
                key={t.id}
                className={cn(
                  "glass-surface glass-strong glass-toast pointer-events-auto flex items-center gap-3 rounded-xl border bg-surface px-4 py-3 text-sm text-fg shadow-lg",
                  t.tone === "error"
                    ? "border-danger"
                    : t.tone === "success"
                      ? "border-success"
                      : "border-border",
                )}
              >
                <span>{t.message}</span>
                <button
                  type="button"
                  aria-label="Cerrar aviso"
                  onClick={() => dismiss(t.id)}
                  className="rounded px-1 text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                >
                  ×
                </button>
              </div>
            ))}
        </div>
        <div role="status" aria-live="polite" className="flex flex-col gap-2">
          {items
            .filter((t) => t.tone !== "error")
            .map((t) => (
              <div
                key={t.id}
                className={cn(
                  "glass-surface glass-strong glass-toast pointer-events-auto flex items-center gap-3 rounded-xl border bg-surface px-4 py-3 text-sm text-fg shadow-lg",
                  t.tone === "error"
                    ? "border-danger"
                    : t.tone === "success"
                      ? "border-success"
                      : "border-border",
                )}
              >
                <span>{t.message}</span>
                <button
                  type="button"
                  aria-label="Cerrar aviso"
                  onClick={() => dismiss(t.id)}
                  className="rounded px-1 text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                >
                  ×
                </button>
              </div>
            ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast debe usarse dentro de <ToastProvider>");
  return ctx;
}
