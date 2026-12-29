"use client";

import { useEffect, useState } from "react";
import type { ActiveSessionView } from "@/server/auth/account";
import { Button } from "@/ui/components";

export function SessionsPanel({ initialSessions }: { initialSessions: ActiveSessionView[] }) {
  const [sessions, setSessions] = useState<ActiveSessionView[]>(initialSessions);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "status" | "error"; text: string } | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);

  async function refresh() {
    const res = await fetch("/api/v1/auth/sessions", { cache: "no-store" });
    if (res.status === 401) {
      window.location.assign("/login");
      return;
    }
    const json = (await res.json()) as { sessions?: ActiveSessionView[] };
    if (res.ok && Array.isArray(json.sessions)) setSessions(json.sessions);
  }

  async function revokeOne(id: string) {
    setBusy(id);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/auth/sessions/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: "{}",
      });
      const json = (await res.json()) as {
        revokedCurrent?: boolean;
        error?: { message: string };
      };
      if (res.ok) {
        if (json.revokedCurrent) {
          window.location.assign("/login");
          return;
        }
        await refresh();
        setMessage({ kind: "status", text: "Sesión cerrada." });
        return;
      }
      setMessage({ kind: "error", text: json.error?.message ?? "No se pudo cerrar la sesión" });
    } catch {
      setMessage({ kind: "error", text: "No se pudo conectar con el servidor" });
    } finally {
      setBusy(null);
    }
  }

  async function revokeBulk(scope: "others" | "all") {
    setBusy(scope);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/auth/sessions", {
        method: "DELETE",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: JSON.stringify({ scope }),
      });
      const json = (await res.json()) as {
        revokedCount?: number;
        error?: { message: string };
      };
      if (res.ok) {
        if (scope === "all") {
          window.location.assign("/login");
          return;
        }
        await refresh();
        setMessage({
          kind: "status",
          text: `Se cerraron ${json.revokedCount ?? 0} sesiones anteriores.`,
        });
        return;
      }
      setMessage({ kind: "error", text: json.error?.message ?? "No se pudieron cerrar sesiones" });
    } catch {
      setMessage({ kind: "error", text: "No se pudo conectar con el servidor" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2" data-testid="active-sessions-list">
        {sessions.map((s) => (
          <li
            key={s.id}
            className="flex flex-col justify-between gap-2 rounded-md border border-border bg-surface-muted p-3 sm:flex-row sm:items-center"
          >
            <div className="min-w-0 text-sm">
              <p className="font-medium text-fg">
                {s.isCurrent ? "Sesión actual" : "Otra sesión"}
                {s.ip ? ` · ${s.ip}` : ""}
              </p>
              <p className="truncate text-xs text-muted">
                {s.userAgent ?? "Navegador desconocido"}
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={!ready || busy !== null}
              onClick={() => revokeOne(s.id)}
            >
              {busy === s.id ? "Cerrando…" : "Cerrar"}
            </Button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={!ready || busy !== null}
          onClick={() => revokeBulk("others")}
        >
          {busy === "others" ? "Cerrando…" : "Cerrar las demás sesiones"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={!ready || busy !== null}
          onClick={() => revokeBulk("all")}
        >
          {busy === "all" ? "Cerrando…" : "Cerrar todas las sesiones"}
        </Button>
      </div>

      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={message.kind === "error" ? "text-sm text-danger" : "text-sm text-muted"}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
