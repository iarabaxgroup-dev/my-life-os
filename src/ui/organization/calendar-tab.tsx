"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/ui/components/button";
import type { CategoryDto } from "@/modules/organization/schema-types";
import type { TaskDto } from "@/modules/tasks/schema-types";
import { expandEventOccurrences } from "@/modules/calendar/rrule";
import type { CalendarEventDto, CalendarOccurrenceDto } from "@/modules/calendar/schema-types";

const MUTATION_HEADERS = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

type CalendarViewMode = "month" | "week" | "day";

const COMMON_TIMEZONES = [
  "Europe/Madrid",
  "UTC",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
] as const;

const RECURRENCE_PRESETS = [
  { value: "", label: "Sin recurrencia" },
  { value: "FREQ=DAILY", label: "Diaria" },
  { value: "FREQ=WEEKLY", label: "Semanal" },
  { value: "FREQ=MONTHLY", label: "Mensual" },
  { value: "FREQ=YEARLY", label: "Anual" },
] as const;

const WEEKDAY_HEADERS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

function utcDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
}

function endOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
}

function addUtcDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

function startOfUtcWeekMonday(d: Date): Date {
  const day = d.getUTCDay(); // 0=Dom..6=Sáb
  const diff = day === 0 ? -6 : 1 - day;
  return addUtcDays(startOfUtcDay(d), diff);
}

function formatUtcRangeLabel(view: CalendarViewMode, anchor: Date): string {
  const y = anchor.getUTCFullYear();
  const m = String(anchor.getUTCMonth() + 1).padStart(2, "0");
  const day = String(anchor.getUTCDate()).padStart(2, "0");
  if (view === "month") return `${y}-${m}`;
  if (view === "day") return `${y}-${m}-${day}`;
  const start = startOfUtcWeekMonday(anchor);
  const end = addUtcDays(start, 6);
  return `${utcDateKey(start)} — ${utcDateKey(end)}`;
}

function formatTimeRange(occ: CalendarOccurrenceDto): string {
  if (occ.allDay) return "Todo el día";
  return `${occ.occurrenceStartAt.slice(11, 16)}–${occ.occurrenceEndAt.slice(11, 16)} UTC`;
}

export interface CalendarTabProps {
  events: CalendarEventDto[];
  categories: CategoryDto[];
  tasks: TaskDto[];
  busy: boolean;
  setBusy: (v: boolean) => void;
  setError: (msg: string | null) => void;
  onEventsChange: (updater: (prev: CalendarEventDto[]) => CalendarEventDto[]) => void;
}

export function CalendarTab({
  events,
  categories,
  tasks,
  busy,
  setBusy,
  setError,
  onEventsChange,
}: CalendarTabProps) {
  const [view, setView] = useState<CalendarViewMode>("month");
  const [anchor, setAnchor] = useState<Date>(() => new Date(Date.UTC(2027, 6, 1)));

  // Create form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startAt, setStartAt] = useState("2027-07-05T09:00");
  const [endAt, setEndAt] = useState("2027-07-05T10:00");
  const [allDay, setAllDay] = useState(false);
  const [rrule, setRrule] = useState("");
  const [timezone, setTimezone] = useState("Europe/Madrid");
  const [color, setColor] = useState("#6366f1");
  const [categoryId, setCategoryId] = useState("");
  const [taskId, setTaskId] = useState("");

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");

  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const { rangeStart, rangeEnd, gridDays } = useMemo(() => {
    if (view === "day") {
      const s = startOfUtcDay(anchor);
      return { rangeStart: s, rangeEnd: endOfUtcDay(anchor), gridDays: [s] };
    }
    if (view === "week") {
      const s = startOfUtcWeekMonday(anchor);
      const days = Array.from({ length: 7 }, (_, i) => addUtcDays(s, i));
      return { rangeStart: s, rangeEnd: endOfUtcDay(addUtcDays(s, 6)), gridDays: days };
    }
    // Month: rejilla completa de semanas L..D que cubren el mes
    const firstOfMonth = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
    const lastOfMonth = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0));
    const gridStart = startOfUtcWeekMonday(firstOfMonth);
    const days: Date[] = [];
    let cur = gridStart;
    while (cur <= lastOfMonth || days.length % 7 !== 0) {
      days.push(cur);
      cur = addUtcDays(cur, 1);
      if (days.length >= 42) break;
    }
    return {
      rangeStart: gridStart,
      rangeEnd: endOfUtcDay(days[days.length - 1] ?? lastOfMonth),
      gridDays: days,
    };
  }, [view, anchor]);

  const visibleOccurrences = useMemo(() => {
    const out: CalendarOccurrenceDto[] = [];
    for (const ev of events) {
      out.push(...expandEventOccurrences(ev, rangeStart, rangeEnd));
    }
    out.sort((a, b) => a.occurrenceStartAt.localeCompare(b.occurrenceStartAt));
    return out;
  }, [events, rangeStart, rangeEnd]);

  const occurrencesByDay = useMemo(() => {
    const map = new Map<string, CalendarOccurrenceDto[]>();
    for (const occ of visibleOccurrences) {
      const key = occ.occurrenceStartAt.slice(0, 10);
      const existing = map.get(key);
      if (existing) {
        existing.push(occ);
      } else {
        map.set(key, [occ]);
      }
    }
    return map;
  }, [visibleOccurrences]);

  function navigate(direction: -1 | 0 | 1) {
    if (direction === 0) {
      setAnchor(startOfUtcDay(new Date()));
      return;
    }
    if (view === "day") {
      setAnchor((prev) => addUtcDays(prev, direction));
    } else if (view === "week") {
      setAnchor((prev) => addUtcDays(prev, direction * 7));
    } else {
      setAnchor(
        (prev) => new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + direction, 1)),
      );
    }
  }

  async function handleCreateEvent(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || !startAt || !endAt || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/calendar/events", {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({
          title: trimmed,
          description: description.trim(),
          startAt,
          endAt,
          allDay,
          ...(rrule ? { rrule } : {}),
          timezone,
          color,
          ...(categoryId ? { categoryId } : {}),
          ...(taskId ? { taskId } : {}),
        }),
      });
      const data = (await res.json()) as {
        event?: CalendarEventDto;
        error?: { message?: string };
      };
      if (!res.ok || !data.event) {
        setError(data.error?.message ?? "No se pudo crear el evento.");
        return;
      }
      onEventsChange((prev) =>
        [...prev, data.event!].sort((a, b) => a.startAt.localeCompare(b.startAt)),
      );
      setTitle("");
      setDescription("");
      setRrule("");
      setAllDay(false);
    } catch {
      setError("Error de red al crear el evento.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(eventId: string) {
    const trimmed = editTitle.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/calendar/events/${eventId}`, {
        method: "PATCH",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({ title: trimmed }),
      });
      const data = (await res.json()) as {
        event?: CalendarEventDto;
        error?: { message?: string };
      };
      if (!res.ok || !data.event) {
        setError(data.error?.message ?? "No se pudo actualizar el evento.");
        return;
      }
      onEventsChange((prev) => prev.map((ev) => (ev.id === eventId ? data.event! : ev)));
      setEditingId(null);
    } catch {
      setError("Error de red al actualizar el evento.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEvent(eventId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/calendar/events/${eventId}`, {
        method: "DELETE",
        headers: MUTATION_HEADERS,
      });
      if (!res.ok) {
        setError("No se pudo eliminar el evento.");
        return;
      }
      onEventsChange((prev) => prev.filter((ev) => ev.id !== eventId));
      if (editingId === eventId) setEditingId(null);
    } catch {
      setError("Error de red al eliminar el evento.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="org-panel-calendar"
      role="tabpanel"
      aria-labelledby="org-tab-calendar"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
          >
            Anterior
          </button>
          <button
            type="button"
            onClick={() => navigate(0)}
            className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={() => navigate(1)}
            className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
          >
            Siguiente
          </button>
          <span className="ml-1 text-sm font-semibold text-ink">
            {formatUtcRangeLabel(view, anchor)}
          </span>
        </div>

        <div role="group" aria-label="Vista del calendario" className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "month", label: "Mes" },
              { id: "week", label: "Semana" },
              { id: "day", label: "Día" },
            ] as const
          ).map((mode) => {
            const active = view === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() => setView(mode.id)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                  active
                    ? "border-accent bg-accent text-on-accent"
                    : "border-line bg-surface text-ink hover:bg-surface-alt"
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>

      {view === "month" ? (
        <div className="rounded-lg border border-line bg-surface p-3">
          <div className="mb-2 grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted">
            {WEEKDAY_HEADERS.map((h) => (
              <div key={h}>{h}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {gridDays.map((day) => {
              const key = utcDateKey(day);
              const dayOccs = occurrencesByDay.get(key) ?? [];
              const inMonth = day.getUTCMonth() === anchor.getUTCMonth();
              return (
                <div
                  key={key}
                  className={`min-h-16 rounded border border-line p-1 text-xs ${
                    inMonth ? "bg-surface text-ink" : "bg-surface-alt text-muted"
                  }`}
                >
                  <div className="font-medium">{day.getUTCDate()}</div>
                  {dayOccs.slice(0, 2).map((occ) => (
                    <div
                      key={`${occ.eventId}-${occ.occurrenceStartAt}`}
                      className="mt-0.5 truncate rounded border border-line bg-surface px-1 py-0.5 text-[11px] text-ink"
                    >
                      {occ.title}
                    </div>
                  ))}
                  {dayOccs.length > 2 ? (
                    <div className="mt-0.5 text-[10px] text-muted">+{dayOccs.length - 2} más</div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : view === "week" ? (
        <div className="grid grid-cols-1 gap-2 rounded-lg border border-line bg-surface p-3 sm:grid-cols-7">
          {gridDays.map((day) => {
            const key = utcDateKey(day);
            const dayOccs = occurrencesByDay.get(key) ?? [];
            return (
              <div
                key={key}
                className="flex flex-col gap-1 rounded border border-line bg-surface p-2"
              >
                <p className="text-xs font-semibold text-ink">{key}</p>
                {dayOccs.length === 0 ? (
                  <p className="text-xs text-muted">Sin eventos</p>
                ) : (
                  dayOccs.map((occ) => (
                    <div
                      key={`${occ.eventId}-${occ.occurrenceStartAt}`}
                      className="rounded border border-line bg-surface-alt px-1.5 py-1 text-xs text-ink"
                    >
                      <p className="font-medium">{occ.title}</p>
                      <p className="text-[11px] text-muted">{formatTimeRange(occ)}</p>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
          <p className="text-sm font-semibold text-ink">Agenda del {utcDateKey(anchor)}</p>
          {visibleOccurrences.length === 0 ? (
            <p className="text-sm text-muted">No hay eventos programados para este día.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {visibleOccurrences.map((occ) => (
                <li
                  key={`${occ.eventId}-${occ.occurrenceStartAt}`}
                  className="rounded-md border border-line bg-surface p-3 text-sm text-ink"
                >
                  <p className="font-medium">{occ.title}</p>
                  <p className="text-xs text-muted">
                    {formatTimeRange(occ)} · {occ.timezone}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <form
        onSubmit={handleCreateEvent}
        className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-cal-title" className="text-xs font-medium text-ink">
            Título del evento
          </label>
          <input
            id="org-cal-title"
            type="text"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Reunión semanal de equipo"
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-cal-desc" className="text-xs font-medium text-ink">
            Descripción del evento (opcional)
          </label>
          <input
            id="org-cal-desc"
            type="text"
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Notas o enlace de la sesión"
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-cal-start" className="text-xs font-medium text-ink">
            Inicio (UTC)
          </label>
          <input
            id="org-cal-start"
            type="datetime-local"
            required
            value={startAt}
            onChange={(e) => setStartAt(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-cal-end" className="text-xs font-medium text-ink">
            Fin (UTC)
          </label>
          <input
            id="org-cal-end"
            type="datetime-local"
            required
            value={endAt}
            onChange={(e) => setEndAt(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-cal-rrule" className="text-xs font-medium text-ink">
            Recurrencia
          </label>
          <select
            id="org-cal-rrule"
            value={rrule}
            onChange={(e) => setRrule(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            {RECURRENCE_PRESETS.map((p) => (
              <option key={p.value || "none"} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-cal-tz" className="text-xs font-medium text-ink">
            Zona horaria
          </label>
          <select
            id="org-cal-tz"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            {COMMON_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-cal-category" className="text-xs font-medium text-ink">
            Categoría del evento (opcional)
          </label>
          <select
            id="org-cal-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">Sin categoría</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-cal-task" className="text-xs font-medium text-ink">
            Tarea vinculada (opcional)
          </label>
          <select
            id="org-cal-task"
            value={taskId}
            onChange={(e) => setTaskId(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">Sin tarea</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-4 sm:col-span-2">
          <label className="flex items-center gap-2 text-xs font-medium text-ink">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            Todo el día
          </label>
          <label
            htmlFor="org-cal-color"
            className="flex items-center gap-2 text-xs font-medium text-ink"
          >
            Color
            <input
              id="org-cal-color"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-7 w-10 rounded border border-line bg-surface"
            />
          </label>
        </div>

        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy}>
            Crear evento
          </Button>
        </div>
      </form>

      {events.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
          No hay eventos en el calendario todavía.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {events.map((ev) => {
            const linkedTask = ev.taskId ? taskById.get(ev.taskId) : undefined;
            const linkedCat = ev.categoryId ? categoryById.get(ev.categoryId) : undefined;
            const isEditing = editingId === ev.id;

            return (
              <li
                key={ev.id}
                className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4"
              >
                {isEditing ? (
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor={`edit-cal-title-${ev.id}`}
                      className="text-xs font-medium text-ink"
                    >
                      Editar título del evento
                    </label>
                    <input
                      id={`edit-cal-title-${ev.id}`}
                      type="text"
                      maxLength={160}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveEdit(ev.id)}
                      >
                        Guardar evento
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
                      <p className="text-sm font-medium text-ink">{ev.title}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span>
                          {ev.startAt.slice(0, 16).replace("T", " ")} →{" "}
                          {ev.endAt.slice(0, 16).replace("T", " ")} UTC
                        </span>
                        <span>{ev.timezone}</span>
                        {ev.allDay ? (
                          <span className="rounded border border-line px-1.5 py-0.5 text-ink">
                            Todo el día
                          </span>
                        ) : null}
                        {ev.rrule ? (
                          <span className="rounded border border-line px-1.5 py-0.5 text-ink">
                            {ev.rrule}
                          </span>
                        ) : null}
                        {linkedCat ? <span>Cat: {linkedCat.name}</span> : null}
                        {linkedTask ? <span>Tarea: {linkedTask.title}</span> : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(ev.id);
                          setEditTitle(ev.title);
                        }}
                        aria-label={`Editar evento ${ev.title}`}
                        className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteEvent(ev.id)}
                        aria-label={`Borrar evento ${ev.title}`}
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
