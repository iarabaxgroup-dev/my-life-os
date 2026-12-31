"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/ui/components/button";
import type { CategoryDto, ProjectDto } from "@/modules/organization/schema-types";
import type { TaskDto } from "@/modules/tasks/schema-types";
import type {
  GoalDto,
  GoalLinkEntityType,
  GoalProgressMode,
  GoalStatus,
} from "@/modules/goals/schema-types";

const MUTATION_HEADERS = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

function statusLabel(status: GoalStatus): string {
  switch (status) {
    case "active":
      return "Activo";
    case "completed":
      return "Completado";
    case "paused":
      return "En pausa";
    case "archived":
      return "Archivado";
  }
}

export interface GoalsTabProps {
  goals: GoalDto[];
  categories: CategoryDto[];
  tasks: TaskDto[];
  projects: ProjectDto[];
  busy: boolean;
  setBusy: (v: boolean) => void;
  setError: (msg: string | null) => void;
  onGoalsChange: (updater: (prev: GoalDto[]) => GoalDto[]) => void;
}

export function GoalsTab({
  goals,
  categories,
  tasks,
  projects,
  busy,
  setBusy,
  setError,
  onGoalsChange,
}: GoalsTabProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [progressMode, setProgressMode] = useState<GoalProgressMode>("MANUAL");
  const [manualProgress, setManualProgress] = useState(0);
  const [categoryId, setCategoryId] = useState("");

  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editStatus, setEditStatus] = useState<GoalStatus>("active");
  const [editMode, setEditMode] = useState<GoalProgressMode>("MANUAL");
  const [editManualProgress, setEditManualProgress] = useState(0);

  // Link form per goal
  const [linkingGoalId, setLinkingGoalId] = useState<string | null>(null);
  const [linkEntityType, setLinkEntityType] = useState<GoalLinkEntityType>("task");
  const [linkEntityId, setLinkEntityId] = useState("");

  async function handleCreateGoal(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/goals", {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({
          title: trimmed,
          description: description.trim(),
          progressMode,
          manualProgress,
          ...(targetDate ? { targetDate } : {}),
          ...(categoryId ? { categoryId } : {}),
        }),
      });
      const data = (await res.json()) as { goal?: GoalDto; error?: { message?: string } };
      if (!res.ok || !data.goal) {
        setError(data.error?.message ?? "No se pudo crear el objetivo.");
        return;
      }
      onGoalsChange((prev) => [data.goal!, ...prev]);
      setTitle("");
      setDescription("");
      setTargetDate("");
      setManualProgress(0);
    } catch {
      setError("Error de red al crear el objetivo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(goalId: string) {
    const trimmed = editTitle.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/goals/${goalId}`, {
        method: "PATCH",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({
          title: trimmed,
          status: editStatus,
          progressMode: editMode,
          manualProgress: editManualProgress,
        }),
      });
      const data = (await res.json()) as { goal?: GoalDto; error?: { message?: string } };
      if (!res.ok || !data.goal) {
        setError(data.error?.message ?? "No se pudo actualizar el objetivo.");
        return;
      }
      onGoalsChange((prev) => prev.map((g) => (g.id === goalId ? data.goal! : g)));
      setEditingId(null);
    } catch {
      setError("Error de red al actualizar el objetivo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteGoal(goalId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/goals/${goalId}`, {
        method: "DELETE",
        headers: MUTATION_HEADERS,
      });
      if (!res.ok) {
        setError("No se pudo eliminar el objetivo.");
        return;
      }
      onGoalsChange((prev) => prev.filter((g) => g.id !== goalId));
      if (editingId === goalId) setEditingId(null);
      if (linkingGoalId === goalId) setLinkingGoalId(null);
    } catch {
      setError("Error de red al eliminar el objetivo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddLink(goalId: string) {
    if (!linkEntityId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/goals/${goalId}/links`, {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({
          entityType: linkEntityType,
          entityId: linkEntityId,
        }),
      });
      const data = (await res.json()) as { goal?: GoalDto; error?: { message?: string } };
      if (!res.ok || !data.goal) {
        setError(data.error?.message ?? "No se pudo vincular la entidad.");
        return;
      }
      onGoalsChange((prev) => prev.map((g) => (g.id === goalId ? data.goal! : g)));
      setLinkEntityId("");
    } catch {
      setError("Error de red al vincular la entidad.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveLink(goalId: string, linkId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/goals/${goalId}/links/${linkId}`, {
        method: "DELETE",
        headers: MUTATION_HEADERS,
      });
      const data = (await res.json()) as { goal?: GoalDto; error?: { message?: string } };
      if (!res.ok || !data.goal) {
        setError(data.error?.message ?? "No se pudo desvincular la entidad.");
        return;
      }
      onGoalsChange((prev) => prev.map((g) => (g.id === goalId ? data.goal! : g)));
    } catch {
      setError("Error de red al desvincular la entidad.");
    } finally {
      setBusy(false);
    }
  }

  const visibleGoals =
    statusFilter === "all" ? goals : goals.filter((g) => g.status === statusFilter);

  return (
    <section
      id="org-panel-goals"
      role="tabpanel"
      aria-labelledby="org-tab-goals"
      className="flex flex-col gap-4"
    >
      <form
        onSubmit={handleCreateGoal}
        className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-goal-title" className="text-xs font-medium text-ink">
            Título del objetivo
          </label>
          <input
            id="org-goal-title"
            type="text"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Lanzar versión 1.0"
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-goal-desc" className="text-xs font-medium text-ink">
            Descripción del objetivo (opcional)
          </label>
          <input
            id="org-goal-desc"
            type="text"
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Criterio de éxito o notas"
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-goal-mode" className="text-xs font-medium text-ink">
            Modo de progreso
          </label>
          <select
            id="org-goal-mode"
            value={progressMode}
            onChange={(e) => setProgressMode(e.target.value as GoalProgressMode)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="MANUAL">Manual (0–100 %)</option>
            <option value="AUTO">Automático (tareas y proyectos)</option>
          </select>
        </div>

        {progressMode === "MANUAL" ? (
          <div className="flex flex-col gap-1">
            <label htmlFor="org-goal-manual" className="text-xs font-medium text-ink">
              Progreso manual (%)
            </label>
            <input
              id="org-goal-manual"
              type="number"
              min={0}
              max={100}
              value={manualProgress}
              onChange={(e) =>
                setManualProgress(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
              }
              className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <label htmlFor="org-goal-target" className="text-xs font-medium text-ink">
              Fecha objetivo (opcional)
            </label>
            <input
              id="org-goal-target"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
        )}

        {progressMode === "MANUAL" ? (
          <div className="flex flex-col gap-1">
            <label htmlFor="org-goal-target-manual" className="text-xs font-medium text-ink">
              Fecha objetivo (opcional)
            </label>
            <input
              id="org-goal-target-manual"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
        ) : null}

        <div className="flex flex-col gap-1">
          <label htmlFor="org-goal-category" className="text-xs font-medium text-ink">
            Categoría del objetivo (opcional)
          </label>
          <select
            id="org-goal-category"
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

        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy}>
            Crear objetivo
          </Button>
        </div>
      </form>

      <div className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2">
        <div className="flex items-center gap-2">
          <label htmlFor="org-goal-status-filter" className="text-xs font-medium text-ink">
            Filtrar estado
          </label>
          <select
            id="org-goal-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
          >
            <option value="all">Todos</option>
            <option value="active">Activo</option>
            <option value="completed">Completado</option>
            <option value="paused">En pausa</option>
            <option value="archived">Archivado</option>
          </select>
        </div>
        <span className="text-xs text-muted">{visibleGoals.length} visibles</span>
      </div>

      {visibleGoals.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
          No hay objetivos en esta vista todavía.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {visibleGoals.map((g) => {
            const isEditing = editingId === g.id;
            const isLinking = linkingGoalId === g.id;
            return (
              <li
                key={g.id}
                className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4"
              >
                {isEditing ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="flex flex-col gap-1 sm:col-span-2">
                      <label
                        htmlFor={`edit-goal-title-${g.id}`}
                        className="text-xs font-medium text-ink"
                      >
                        Editar título del objetivo
                      </label>
                      <input
                        id={`edit-goal-title-${g.id}`}
                        type="text"
                        maxLength={160}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`edit-goal-status-${g.id}`}
                        className="text-xs font-medium text-ink"
                      >
                        Estado del objetivo
                      </label>
                      <select
                        id={`edit-goal-status-${g.id}`}
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as GoalStatus)}
                        className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                      >
                        <option value="active">Activo</option>
                        <option value="completed">Completado</option>
                        <option value="paused">En pausa</option>
                        <option value="archived">Archivado</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`edit-goal-mode-${g.id}`}
                        className="text-xs font-medium text-ink"
                      >
                        Modo de progreso del objetivo
                      </label>
                      <select
                        id={`edit-goal-mode-${g.id}`}
                        value={editMode}
                        onChange={(e) => setEditMode(e.target.value as GoalProgressMode)}
                        className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                      >
                        <option value="MANUAL">Manual</option>
                        <option value="AUTO">Automático</option>
                      </select>
                    </div>
                    {editMode === "MANUAL" ? (
                      <div className="flex flex-col gap-1 sm:col-span-2">
                        <label
                          htmlFor={`edit-goal-manual-${g.id}`}
                          className="text-xs font-medium text-ink"
                        >
                          Progreso manual del objetivo (%)
                        </label>
                        <input
                          id={`edit-goal-manual-${g.id}`}
                          type="number"
                          min={0}
                          max={100}
                          value={editManualProgress}
                          onChange={(e) =>
                            setEditManualProgress(
                              Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                            )
                          }
                          className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                        />
                      </div>
                    ) : null}
                    <div className="flex flex-wrap gap-2 sm:col-span-2">
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveEdit(g.id)}
                      >
                        Guardar objetivo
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
                  <>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-col gap-1">
                        <p className="text-sm font-medium text-ink">{g.title}</p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                          <span>Estado: {statusLabel(g.status)}</span>
                          <span>Modo: {g.progressMode === "AUTO" ? "Automático" : "Manual"}</span>
                          <span>Progreso: {g.progress}%</span>
                          {g.progressMode === "AUTO" ? (
                            <span>
                              Tareas: {g.completedCount}/{g.totalCount}
                            </span>
                          ) : null}
                          {g.targetDate ? <span>Meta: {g.targetDate}</span> : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setLinkingGoalId(isLinking ? null : g.id);
                            setLinkEntityType("task");
                            setLinkEntityId("");
                          }}
                          aria-label={`Vincular en ${g.title}`}
                          className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
                        >
                          Vincular
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingId(g.id);
                            setEditTitle(g.title);
                            setEditStatus(g.status);
                            setEditMode(g.progressMode);
                            setEditManualProgress(g.manualProgress);
                          }}
                          aria-label={`Editar objetivo ${g.title}`}
                          className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteGoal(g.id)}
                          aria-label={`Borrar objetivo ${g.title}`}
                          className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-danger hover:bg-surface-alt"
                        >
                          Borrar
                        </button>
                      </div>
                    </div>

                    <div
                      role="progressbar"
                      aria-label={`Progreso de ${g.title}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={g.progress}
                      className="h-2 w-full overflow-hidden rounded-full bg-surface-alt"
                    >
                      <div className="h-full bg-accent" style={{ width: `${g.progress}%` }} />
                    </div>

                    {g.links.length > 0 ? (
                      <ul className="flex flex-wrap gap-2">
                        {g.links.map((l) => (
                          <li
                            key={l.id}
                            className="flex items-center gap-1.5 rounded-md border border-line bg-surface-alt px-2 py-1 text-xs text-ink"
                          >
                            <span>
                              {l.entityType === "project" ? "Proyecto" : "Tarea"}:{" "}
                              {l.entityTitle ?? l.entityId}
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemoveLink(g.id, l.id)}
                              aria-label={`Desvincular ${l.entityTitle ?? l.entityId}`}
                              className="text-danger underline"
                            >
                              Desvincular
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    {isLinking ? (
                      <div className="flex flex-wrap items-end gap-2 rounded-md border border-line bg-surface-alt p-3">
                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor={`link-type-${g.id}`}
                            className="text-xs font-medium text-ink"
                          >
                            Tipo de vínculo
                          </label>
                          <select
                            id={`link-type-${g.id}`}
                            value={linkEntityType}
                            onChange={(e) => {
                              setLinkEntityType(e.target.value as GoalLinkEntityType);
                              setLinkEntityId("");
                            }}
                            className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                          >
                            <option value="task">Tarea</option>
                            <option value="project">Proyecto</option>
                          </select>
                        </div>

                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor={`link-entity-${g.id}`}
                            className="text-xs font-medium text-ink"
                          >
                            Elemento a vincular
                          </label>
                          <select
                            id={`link-entity-${g.id}`}
                            value={linkEntityId}
                            onChange={(e) => setLinkEntityId(e.target.value)}
                            className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                          >
                            <option value="">Selecciona…</option>
                            {linkEntityType === "task"
                              ? tasks.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.title}
                                  </option>
                                ))
                              : projects.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                          </select>
                        </div>

                        <Button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAddLink(g.id)}
                        >
                          Añadir vínculo
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
