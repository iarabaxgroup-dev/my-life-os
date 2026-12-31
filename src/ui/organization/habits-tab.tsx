"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/ui/components/button";
import type { CategoryDto } from "@/modules/organization/schema-types";
import type { HabitDto, HabitFrequency, HabitFrequencyKind } from "@/modules/habits/schema-types";

const MUTATION_HEADERS = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

const WEEKDAY_OPTIONS = [
  { day: 1, label: "Lun" },
  { day: 2, label: "Mar" },
  { day: 3, label: "Mié" },
  { day: 4, label: "Jue" },
  { day: 5, label: "Vie" },
  { day: 6, label: "Sáb" },
  { day: 7, label: "Dom" },
] as const;

function frequencyLabel(freq: HabitFrequency): string {
  switch (freq.kind) {
    case "daily":
      return "Diaria";
    case "weekly_count":
      return `${freq.daysPerWeek} días/semana`;
    case "specific_days": {
      const names = freq.days
        .map((d) => WEEKDAY_OPTIONS.find((w) => w.day === d)?.label ?? String(d))
        .join(", ");
      return `Días: ${names}`;
    }
  }
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface HabitsTabProps {
  habits: HabitDto[];
  categories: CategoryDto[];
  busy: boolean;
  setBusy: (v: boolean) => void;
  setError: (msg: string | null) => void;
  onHabitsChange: (updater: (prev: HabitDto[]) => HabitDto[]) => void;
}

export function HabitsTab({
  habits,
  categories,
  busy,
  setBusy,
  setError,
  onHabitsChange,
}: HabitsTabProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [freqKind, setFreqKind] = useState<HabitFrequencyKind>("daily");
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [specificDays, setSpecificDays] = useState<number[]>([1, 3, 5]);
  const [targetPerPeriod, setTargetPerPeriod] = useState(1);
  const [categoryId, setCategoryId] = useState("");
  const [color, setColor] = useState("#10b981");
  const [showArchived, setShowArchived] = useState(false);

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  function toggleSpecificDay(day: number) {
    setSpecificDays((prev) => {
      if (prev.includes(day)) {
        return prev.length > 1 ? prev.filter((d) => d !== day) : prev;
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  }

  function buildFrequency(): HabitFrequency {
    if (freqKind === "weekly_count") return { kind: "weekly_count", daysPerWeek };
    if (freqKind === "specific_days") return { kind: "specific_days", days: specificDays };
    return { kind: "daily" };
  }

  async function handleCreateHabit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/habits", {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({
          name: trimmed,
          description: description.trim(),
          frequency: buildFrequency(),
          targetPerPeriod,
          color,
          ...(categoryId ? { categoryId } : {}),
        }),
      });
      const data = (await res.json()) as { habit?: HabitDto; error?: { message?: string } };
      if (!res.ok || !data.habit) {
        setError(data.error?.message ?? "No se pudo crear el hábito.");
        return;
      }
      onHabitsChange((prev) => [data.habit!, ...prev]);
      setName("");
      setDescription("");
      setTargetPerPeriod(1);
    } catch {
      setError("Error de red al crear el hábito.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleToday(habit: HabitDto) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const nextValue = habit.stats.todayCompleted ? 0 : habit.targetPerPeriod;
      const res = await fetch(`/api/v1/habits/${habit.id}/logs`, {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({ date: todayUtc(), value: nextValue }),
      });
      const data = (await res.json()) as { habit?: HabitDto; error?: { message?: string } };
      if (!res.ok || !data.habit) {
        setError(data.error?.message ?? "No se pudo registrar el cumplimiento.");
        return;
      }
      onHabitsChange((prev) => prev.map((h) => (h.id === habit.id ? data.habit! : h)));
    } catch {
      setError("Error de red al registrar el hábito.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(habitId: string) {
    const trimmed = editName.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/habits/${habitId}`, {
        method: "PATCH",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await res.json()) as { habit?: HabitDto; error?: { message?: string } };
      if (!res.ok || !data.habit) {
        setError(data.error?.message ?? "No se pudo actualizar el hábito.");
        return;
      }
      onHabitsChange((prev) => prev.map((h) => (h.id === habitId ? data.habit! : h)));
      setEditingId(null);
    } catch {
      setError("Error de red al actualizar el hábito.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleArchive(habit: HabitDto) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/habits/${habit.id}`, {
        method: "PATCH",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({ archived: habit.archivedAt === null }),
      });
      const data = (await res.json()) as { habit?: HabitDto; error?: { message?: string } };
      if (!res.ok || !data.habit) {
        setError(data.error?.message ?? "No se pudo actualizar el archivo del hábito.");
        return;
      }
      onHabitsChange((prev) => prev.map((h) => (h.id === habit.id ? data.habit! : h)));
    } catch {
      setError("Error de red al archivar el hábito.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteHabit(habitId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/habits/${habitId}`, {
        method: "DELETE",
        headers: MUTATION_HEADERS,
      });
      if (!res.ok) {
        setError("No se pudo eliminar el hábito.");
        return;
      }
      onHabitsChange((prev) => prev.filter((h) => h.id !== habitId));
      if (editingId === habitId) setEditingId(null);
    } catch {
      setError("Error de red al eliminar el hábito.");
    } finally {
      setBusy(false);
    }
  }

  const visibleHabits = habits.filter((h) => (showArchived ? true : h.archivedAt === null));

  return (
    <section
      id="org-panel-habits"
      role="tabpanel"
      aria-labelledby="org-tab-habits"
      className="flex flex-col gap-4"
    >
      <form
        onSubmit={handleCreateHabit}
        className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-habit-name" className="text-xs font-medium text-ink">
            Nombre del hábito
          </label>
          <input
            id="org-habit-name"
            type="text"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Leer 20 páginas"
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-habit-desc" className="text-xs font-medium text-ink">
            Descripción del hábito (opcional)
          </label>
          <input
            id="org-habit-desc"
            type="text"
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Detalle o motivación"
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-habit-freq" className="text-xs font-medium text-ink">
            Frecuencia
          </label>
          <select
            id="org-habit-freq"
            value={freqKind}
            onChange={(e) => setFreqKind(e.target.value as HabitFrequencyKind)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="daily">Diaria</option>
            <option value="weekly_count">X días por semana</option>
            <option value="specific_days">Días concretos</option>
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-habit-target" className="text-xs font-medium text-ink">
            Objetivo por día
          </label>
          <input
            id="org-habit-target"
            type="number"
            min={1}
            max={1000}
            value={targetPerPeriod}
            onChange={(e) => setTargetPerPeriod(Math.max(1, Number(e.target.value) || 1))}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        {freqKind === "weekly_count" ? (
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor="org-habit-dpw" className="text-xs font-medium text-ink">
              Días por semana (1–7)
            </label>
            <input
              id="org-habit-dpw"
              type="number"
              min={1}
              max={7}
              value={daysPerWeek}
              onChange={(e) =>
                setDaysPerWeek(Math.min(7, Math.max(1, Number(e.target.value) || 1)))
              }
              className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
        ) : null}

        {freqKind === "specific_days" ? (
          <fieldset className="flex flex-wrap gap-2 sm:col-span-2">
            <legend className="mb-1 text-xs font-medium text-ink">Días programados</legend>
            {WEEKDAY_OPTIONS.map((w) => (
              <label key={w.day} className="flex items-center gap-1 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={specificDays.includes(w.day)}
                  onChange={() => toggleSpecificDay(w.day)}
                />
                {w.label}
              </label>
            ))}
          </fieldset>
        ) : null}

        <div className="flex flex-col gap-1">
          <label htmlFor="org-habit-category" className="text-xs font-medium text-ink">
            Categoría del hábito (opcional)
          </label>
          <select
            id="org-habit-category"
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

        <div className="flex items-end gap-3">
          <label
            htmlFor="org-habit-color"
            className="flex items-center gap-2 text-xs font-medium text-ink"
          >
            Color
            <input
              id="org-habit-color"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-7 w-10 rounded border border-line bg-surface"
            />
          </label>
        </div>

        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy}>
            Crear hábito
          </Button>
        </div>
      </form>

      <div className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2">
        <label className="flex items-center gap-2 text-xs font-medium text-ink">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          Mostrar hábitos archivados
        </label>
        <span className="text-xs text-muted">{visibleHabits.length} visibles</span>
      </div>

      {visibleHabits.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
          No hay hábitos activos todavía.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {visibleHabits.map((h) => {
            const isEditing = editingId === h.id;
            return (
              <li
                key={h.id}
                className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4"
              >
                {isEditing ? (
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor={`edit-habit-name-${h.id}`}
                      className="text-xs font-medium text-ink"
                    >
                      Editar nombre del hábito
                    </label>
                    <input
                      id={`edit-habit-name-${h.id}`}
                      type="text"
                      maxLength={120}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveEdit(h.id)}
                      >
                        Guardar hábito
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
                      <p className="text-sm font-medium text-ink">
                        {h.name}
                        {h.archivedAt ? " (Archivado)" : ""}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span>{frequencyLabel(h.frequency)}</span>
                        <span>Racha actual: {h.stats.currentStreak}</span>
                        <span>Mejor racha: {h.stats.bestStreak}</span>
                        <span>
                          Periodo: {h.stats.periodCompleted}/{h.stats.periodTarget}
                        </span>
                        <span>30d: {h.stats.rate30Days}%</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleToday(h)}
                        aria-label={
                          h.stats.todayCompleted
                            ? `Desmarcar hoy ${h.name}`
                            : `Marcar hoy ${h.name}`
                        }
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          h.stats.todayCompleted
                            ? "border-accent bg-accent text-on-accent"
                            : "border-line bg-surface text-ink hover:bg-surface-alt"
                        }`}
                      >
                        {h.stats.todayCompleted ? "Desmarcar hoy" : "Marcar hoy"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(h.id);
                          setEditName(h.name);
                        }}
                        aria-label={`Editar hábito ${h.name}`}
                        className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleArchive(h)}
                        aria-label={
                          h.archivedAt
                            ? `Desarchivar hábito ${h.name}`
                            : `Archivar hábito ${h.name}`
                        }
                        className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
                      >
                        {h.archivedAt ? "Desarchivar" : "Archivar"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteHabit(h.id)}
                        aria-label={`Borrar hábito ${h.name}`}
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
