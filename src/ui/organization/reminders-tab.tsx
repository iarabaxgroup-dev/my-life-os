"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/ui/components/button";
import type { TaskDto } from "@/modules/tasks/schema-types";
import {
  REMINDER_ENTITY_TYPES,
  type ReminderDto,
  type ReminderEntityType,
  type ReminderStatusFilter,
} from "@/modules/reminders/schema-types";

const MUTATION_HEADERS = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

function entityTypeLabel(entityType: ReminderEntityType): string {
  switch (entityType) {
    case "task":
      return "Tarea";
    case "event":
      return "Evento";
    case "subscription":
      return "Suscripción";
    case "custom":
      return "Personalizado";
  }
}

function toLocalInputValue(iso: string): string {
  // Convierte ISO UTC a YYYY-MM-DDTHH:mm (UTC) para edición determinista.
  return iso.slice(0, 16);
}

function formatRemindAt(iso: string): string {
  return iso.slice(0, 16).replace("T", " ");
}

export interface RemindersTabProps {
  reminders: ReminderDto[];
  tasks: TaskDto[];
  busy: boolean;
  setBusy: (v: boolean) => void;
  setError: (msg: string | null) => void;
  onRemindersChange: (updater: (prev: ReminderDto[]) => ReminderDto[]) => void;
}

export function RemindersTab({
  reminders,
  tasks,
  busy,
  setBusy,
  setError,
  onRemindersChange,
}: RemindersTabProps) {
  const [title, setTitle] = useState("");
  const [entityType, setEntityType] = useState<ReminderEntityType>("custom");
  const [entityId, setEntityId] = useState("");
  const [remindAt, setRemindAt] = useState("2027-08-01T09:00");

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editRemindAt, setEditRemindAt] = useState("");

  // Live filters
  const [filterStatus, setFilterStatus] = useState<"" | ReminderStatusFilter>("");
  const [filterEntityType, setFilterEntityType] = useState<"" | ReminderEntityType>("");

  const taskById = new Map(tasks.map((t) => [t.id, t]));

  async function handleCreateReminder(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || !remindAt || busy) return;
    if (entityType === "task" && !entityId) {
      setError("Selecciona una tarea para el recordatorio.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/reminders", {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({
          title: trimmed,
          entityType,
          ...(entityType === "task" ? { entityId } : {}),
          remindAt,
        }),
      });
      const data = (await res.json()) as { reminder?: ReminderDto; error?: { message?: string } };
      if (!res.ok || !data.reminder) {
        setError(data.error?.message ?? "No se pudo crear el recordatorio.");
        return;
      }
      onRemindersChange((prev) =>
        [...prev, data.reminder!].sort((a, b) => a.remindAt.localeCompare(b.remindAt)),
      );
      setTitle("");
      if (entityType === "task") setEntityId("");
    } catch {
      setError("Error de red al crear el recordatorio.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(reminderId: string) {
    const trimmed = editTitle.trim();
    if (!trimmed || !editRemindAt || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/reminders/${reminderId}`, {
        method: "PATCH",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({
          title: trimmed,
          remindAt: editRemindAt,
        }),
      });
      const data = (await res.json()) as { reminder?: ReminderDto; error?: { message?: string } };
      if (!res.ok || !data.reminder) {
        setError(data.error?.message ?? "No se pudo actualizar el recordatorio.");
        return;
      }
      onRemindersChange((prev) =>
        prev
          .map((r) => (r.id === reminderId ? data.reminder! : r))
          .sort((a, b) => a.remindAt.localeCompare(b.remindAt)),
      );
      setEditingId(null);
    } catch {
      setError("Error de red al actualizar el recordatorio.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteReminder(reminderId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/reminders/${reminderId}`, {
        method: "DELETE",
        headers: MUTATION_HEADERS,
      });
      if (!res.ok) {
        setError("No se pudo eliminar el recordatorio.");
        return;
      }
      onRemindersChange((prev) => prev.filter((r) => r.id !== reminderId));
      if (editingId === reminderId) setEditingId(null);
    } catch {
      setError("Error de red al eliminar el recordatorio.");
    } finally {
      setBusy(false);
    }
  }

  const visibleReminders = reminders.filter((r) => {
    if (filterStatus === "pending" && r.sentAt !== null) return false;
    if (filterStatus === "sent" && r.sentAt === null) return false;
    if (filterEntityType && r.entityType !== filterEntityType) return false;
    return true;
  });

  return (
    <section
      id="org-panel-reminders"
      role="tabpanel"
      aria-labelledby="org-tab-reminders"
      className="flex flex-col gap-4"
    >
      <form
        onSubmit={handleCreateReminder}
        className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-reminder-title" className="text-xs font-medium text-ink">
            Título del recordatorio
          </label>
          <input
            id="org-reminder-title"
            type="text"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Revisar entrega semanal"
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-reminder-type" className="text-xs font-medium text-ink">
            Tipo de recordatorio
          </label>
          <select
            id="org-reminder-type"
            value={entityType}
            onChange={(e) => {
              const next = e.target.value as ReminderEntityType;
              setEntityType(next);
              if (next !== "task") setEntityId("");
            }}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            {REMINDER_ENTITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {entityTypeLabel(t)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-reminder-at" className="text-xs font-medium text-ink">
            Fecha y hora del aviso (UTC)
          </label>
          <input
            id="org-reminder-at"
            type="datetime-local"
            required
            value={remindAt}
            onChange={(e) => setRemindAt(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        {entityType === "task" ? (
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor="org-reminder-task" className="text-xs font-medium text-ink">
              Tarea asociada
            </label>
            <select
              id="org-reminder-task"
              required
              value={entityId}
              onChange={(e) => setEntityId(e.target.value)}
              className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
            >
              <option value="">Selecciona una tarea…</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy}>
            Crear recordatorio
          </Button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="org-reminder-filter-status" className="text-xs font-medium text-ink">
            Filtrar recordatorios por estado
          </label>
          <select
            id="org-reminder-filter-status"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as "" | ReminderStatusFilter)}
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
          >
            <option value="">Todos</option>
            <option value="pending">Pendientes</option>
            <option value="sent">Enviados</option>
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-reminder-filter-type" className="text-xs font-medium text-ink">
            Filtrar recordatorios por tipo
          </label>
          <select
            id="org-reminder-filter-type"
            value={filterEntityType}
            onChange={(e) => setFilterEntityType(e.target.value as "" | ReminderEntityType)}
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
          >
            <option value="">Todos los tipos</option>
            {REMINDER_ENTITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {entityTypeLabel(t)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {visibleReminders.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
          No hay recordatorios que coincidan con el filtro actual.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {visibleReminders.map((r) => {
            const linkedTask =
              r.entityType === "task" && r.entityId ? taskById.get(r.entityId) : undefined;
            const isEditing = editingId === r.id;

            return (
              <li
                key={r.id}
                className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4"
              >
                {isEditing ? (
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor={`edit-rem-title-${r.id}`}
                      className="text-xs font-medium text-ink"
                    >
                      Editar título del recordatorio
                    </label>
                    <input
                      id={`edit-rem-title-${r.id}`}
                      type="text"
                      maxLength={160}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                    />
                    <label htmlFor={`edit-rem-at-${r.id}`} className="text-xs font-medium text-ink">
                      Editar fecha y hora (UTC)
                    </label>
                    <input
                      id={`edit-rem-at-${r.id}`}
                      type="datetime-local"
                      value={editRemindAt}
                      onChange={(e) => setEditRemindAt(e.target.value)}
                      className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveEdit(r.id)}
                      >
                        Guardar cambios
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => setEditingId(null)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-medium text-ink">{r.title}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span className="rounded border border-line px-1.5 py-0.5 text-ink">
                          {r.sentAt ? "Enviado" : "Pendiente"}
                        </span>
                        <span>{entityTypeLabel(r.entityType)}</span>
                        <span>Aviso: {formatRemindAt(r.remindAt)} UTC</span>
                        {linkedTask ? <span>Tarea: {linkedTask.title}</span> : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(r.id);
                          setEditTitle(r.title);
                          setEditRemindAt(toLocalInputValue(r.remindAt));
                        }}
                        aria-label={`Editar recordatorio ${r.title}`}
                        className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteReminder(r.id)}
                        aria-label={`Borrar recordatorio ${r.title}`}
                        className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-danger hover:bg-surface-alt"
                      >
                        Borrar
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
