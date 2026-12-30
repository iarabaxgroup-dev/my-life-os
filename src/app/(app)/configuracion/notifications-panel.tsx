"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  NotificationInbox,
  NotificationPreferenceView,
  NotificationType,
  NotificationView,
} from "@/modules/notifications";
import { Button } from "@/ui/components";

const POLL_INTERVAL_MS = 60_000;

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function NotificationsPanel({
  initialInbox,
  initialPreferences,
}: {
  initialInbox: NotificationInbox;
  initialPreferences: NotificationPreferenceView[];
}) {
  const [notifications, setNotifications] = useState<NotificationView[]>(
    initialInbox.notifications,
  );
  const [unreadCount, setUnreadCount] = useState<number>(initialInbox.unreadCount);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [preferences, setPreferences] = useState<NotificationPreferenceView[]>(initialPreferences);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "status" | "error"; text: string } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  const refreshInbox = useCallback(async (onlyUnread: boolean) => {
    const query = onlyUnread ? "?unread=true" : "";
    const res = await fetch(`/api/v1/notifications${query}`, { cache: "no-store" });
    if (res.status === 401) {
      window.location.assign("/login");
      return;
    }
    const json = (await res.json()) as {
      notifications?: NotificationView[];
      unreadCount?: number;
    };
    if (res.ok && Array.isArray(json.notifications) && typeof json.unreadCount === "number") {
      setNotifications(json.notifications);
      setUnreadCount(json.unreadCount);
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshInbox(unreadOnly);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [refreshInbox, unreadOnly]);

  async function toggleFilter(nextUnreadOnly: boolean) {
    setUnreadOnly(nextUnreadOnly);
    setBusy("filter");
    setMessage(null);
    try {
      await refreshInbox(nextUnreadOnly);
    } catch {
      setMessage({ kind: "error", text: "No se pudieron cargar las notificaciones" });
    } finally {
      setBusy(null);
    }
  }

  async function markOneRead(id: string) {
    setBusy(id);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: "{}",
      });
      if (res.status === 401) {
        window.location.assign("/login");
        return;
      }
      const json = (await res.json()) as { error?: { message: string } };
      if (!res.ok) {
        setMessage({
          kind: "error",
          text: json.error?.message ?? "No se pudo marcar como leída",
        });
        return;
      }
      await refreshInbox(unreadOnly);
      setMessage({ kind: "status", text: "Notificación marcada como leída." });
    } catch {
      setMessage({ kind: "error", text: "No se pudo conectar con el servidor" });
    } finally {
      setBusy(null);
    }
  }

  async function markAllRead() {
    setBusy("read-all");
    setMessage(null);
    try {
      const res = await fetch("/api/v1/notifications/read-all", {
        method: "POST",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: "{}",
      });
      if (res.status === 401) {
        window.location.assign("/login");
        return;
      }
      const json = (await res.json()) as { updatedCount?: number; error?: { message: string } };
      if (!res.ok) {
        setMessage({
          kind: "error",
          text: json.error?.message ?? "No se pudieron marcar como leídas",
        });
        return;
      }
      await refreshInbox(unreadOnly);
      setMessage({
        kind: "status",
        text: `Marcadas como leídas (${json.updatedCount ?? 0}).`,
      });
    } catch {
      setMessage({ kind: "error", text: "No se pudo conectar con el servidor" });
    } finally {
      setBusy(null);
    }
  }

  async function savePreference(type: NotificationType, enabled: boolean, leadDays: number | null) {
    const previous = preferences;
    setPreferences((cur) =>
      cur.map((item) => (item.type === type ? { ...item, enabled, leadDays } : item)),
    );
    setBusy(`pref:${type}`);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/notifications/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-requested-with": "myos" },
        body: JSON.stringify({ type, enabled, leadDays }),
      });
      if (res.status === 401) {
        window.location.assign("/login");
        return;
      }
      const json = (await res.json()) as {
        preferences?: NotificationPreferenceView[];
        error?: { message: string };
      };
      if (!res.ok) {
        setPreferences(previous);
        setMessage({
          kind: "error",
          text: json.error?.message ?? "No se pudo guardar la preferencia",
        });
        return;
      }
      if (Array.isArray(json.preferences)) {
        setPreferences(json.preferences);
      }
      setMessage({ kind: "status", text: "Preferencia de notificación guardada." });
    } catch {
      setPreferences(previous);
      setMessage({ kind: "error", text: "No se pudo conectar con el servidor" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6" data-notifications-panel>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted" data-notifications-unread-count={unreadCount}>
          {unreadCount === 0
            ? "No tienes notificaciones sin leer."
            : unreadCount === 1
              ? "1 notificación sin leer."
              : `${unreadCount} notificaciones sin leer.`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={unreadOnly ? "secondary" : "primary"}
            disabled={!ready || busy !== null}
            onClick={() => void toggleFilter(false)}
          >
            Todas
          </Button>
          <Button
            type="button"
            variant={unreadOnly ? "primary" : "secondary"}
            disabled={!ready || busy !== null}
            onClick={() => void toggleFilter(true)}
          >
            Solo sin leer
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!ready || busy !== null}
            onClick={() => void toggleFilter(unreadOnly)}
          >
            Actualizar
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!ready || busy !== null || unreadCount === 0}
            onClick={() => void markAllRead()}
          >
            Marcar todas como leídas
          </Button>
        </div>
      </div>

      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={message.kind === "error" ? "text-sm text-danger" : "text-sm text-muted"}
        >
          {message.text}
        </p>
      )}

      {notifications.length === 0 ? (
        <p className="text-sm text-muted">No hay notificaciones en esta vista.</p>
      ) : (
        <ul className="flex flex-col gap-3" data-notifications-list>
          {notifications.map((item) => {
            const isUnread = item.readAt === null;
            return (
              <li
                key={item.id}
                data-notification-id={item.id}
                data-notification-read={isUnread ? "false" : "true"}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border/60 p-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{item.title}</span>
                    <span className="rounded bg-surface-strong px-2 py-0.5 text-xs text-muted">
                      {isUnread ? "Sin leer" : "Leída"}
                    </span>
                  </div>
                  {item.body && <p className="text-sm text-muted">{item.body}</p>}
                  <p className="text-xs text-muted">
                    {item.type} · {formatDate(item.createdAt)}
                  </p>
                </div>
                {isUnread && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!ready || busy !== null}
                    onClick={() => void markOneRead(item.id)}
                  >
                    Marcar leída
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="border-t border-border/60 pt-4">
        <h3 className="mb-3 text-base font-semibold">Preferencias de avisos</h3>
        <ul className="flex flex-col gap-3" data-notification-preferences>
          {preferences.map((pref) => (
            <li
              key={pref.type}
              data-preference-type={pref.type}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/40 p-3"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={pref.enabled}
                    disabled={!ready || busy !== null}
                    onChange={(e) =>
                      void savePreference(pref.type, e.target.checked, pref.leadDays)
                    }
                  />
                  <span>{pref.label}</span>
                </label>
                <p className="text-xs text-muted">{pref.description}</p>
              </div>
              {pref.leadDays !== null && (
                <label className="flex items-center gap-2 text-xs text-muted">
                  <span>Antelación (días)</span>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={pref.leadDays}
                    disabled={!ready || busy !== null}
                    className="w-20 rounded border border-border bg-surface px-2 py-1 text-sm text-fg"
                    onChange={(e) => {
                      const next = Number.parseInt(e.target.value, 10);
                      if (Number.isInteger(next) && next >= 0 && next <= 365) {
                        void savePreference(pref.type, pref.enabled, next);
                      }
                    }}
                  />
                </label>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
