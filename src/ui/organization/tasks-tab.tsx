"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/ui/components/button";
import type { CategoryDto, ProjectDto, TagDto } from "@/modules/organization/schema-types";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskDto,
  type TaskPriority,
  type TaskStatus,
} from "@/modules/tasks/schema-types";

const MUTATION_HEADERS = {
  "Content-Type": "application/json",
  "X-Requested-With": "myos",
};

function taskStatusLabel(status: TaskStatus): string {
  switch (status) {
    case "pending":
      return "Pendiente";
    case "in_progress":
      return "En curso";
    case "completed":
      return "Completada";
    case "cancelled":
      return "Cancelada";
  }
}

function taskPriorityLabel(priority: TaskPriority): string {
  switch (priority) {
    case 1:
      return "P1 · Urgente";
    case 2:
      return "P2 · Alta";
    case 3:
      return "P3 · Normal";
    case 4:
      return "P4 · Baja";
  }
}

export interface TasksTabProps {
  tasks: TaskDto[];
  projects: ProjectDto[];
  categories: CategoryDto[];
  tags: TagDto[];
  busy: boolean;
  setBusy: (v: boolean) => void;
  setError: (msg: string | null) => void;
  onTasksChange: (updater: (prev: TaskDto[]) => TaskDto[]) => void;
}

export function TasksTab({
  tasks,
  projects,
  categories,
  tags,
  busy,
  setBusy,
  setError,
  onTasksChange,
}: TasksTabProps) {
  // Create form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>(3);
  const [projectId, setProjectId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [parentId, setParentId] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPriority, setEditPriority] = useState<TaskPriority>(3);

  // Live filters
  const [searchQ, setSearchQ] = useState("");
  const [filterStatus, setFilterStatus] = useState<"" | TaskStatus>("");
  const [filterPriority, setFilterPriority] = useState("");
  const [filterProjectId, setFilterProjectId] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [filterTagId, setFilterTagId] = useState("");

  function toggleTagSelection(tagId: string) {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  }

  async function handleCreateTask(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/tasks", {
        method: "POST",
        headers: MUTATION_HEADERS,
        body: JSON.stringify({
          title: trimmed,
          description: description.trim(),
          priority,
          ...(projectId ? { projectId } : {}),
          ...(categoryId ? { categoryId } : {}),
          ...(parentId ? { parentId } : {}),
          ...(dueAt ? { dueAt } : {}),
          tagIds: selectedTagIds,
        }),
      });
      const data = (await res.json()) as { task?: TaskDto; error?: { message?: string } };
      if (!res.ok || !data.task) {
        setError(data.error?.message ?? "No se pudo crear la tarea.");
        return;
      }
      onTasksChange((prev) => [data.task!, ...prev]);
      setTitle("");
      setDescription("");
      setPriority(3);
      setParentId("");
      setDueAt("");
      setSelectedTagIds([]);
    } catch {
      setError("Error de red al crear la tarea.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePatchTask(taskId: string, body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/tasks/${taskId}`, {
        method: "PATCH",
        headers: MUTATION_HEADERS,
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { task?: TaskDto; error?: { message?: string } };
      if (!res.ok || !data.task) {
        setError(data.error?.message ?? "No se pudo actualizar la tarea.");
        return;
      }
      onTasksChange((prev) => prev.map((t) => (t.id === taskId ? data.task! : t)));
    } catch {
      setError("Error de red al actualizar la tarea.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/tasks/${taskId}`, {
        method: "DELETE",
        headers: MUTATION_HEADERS,
      });
      if (!res.ok) {
        setError("No se pudo eliminar la tarea.");
        return;
      }
      onTasksChange((prev) => prev.filter((t) => t.id !== taskId));
    } catch {
      setError("Error de red al eliminar la tarea.");
    } finally {
      setBusy(false);
    }
  }

  function startEdit(task: TaskDto) {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditDescription(task.description);
    setEditPriority(task.priority);
  }

  async function handleSaveEdit(e: FormEvent, taskId: string) {
    e.preventDefault();
    const trimmed = editTitle.trim();
    if (!trimmed) return;
    await handlePatchTask(taskId, {
      title: trimmed,
      description: editDescription.trim(),
      priority: editPriority,
    });
    setEditingId(null);
  }

  const normalizedQ = searchQ.trim().toLowerCase();
  const filteredTasks = tasks.filter((t) => {
    if (filterStatus && t.status !== filterStatus) return false;
    if (filterPriority && String(t.priority) !== String(filterPriority)) return false;
    if (filterProjectId && t.projectId !== filterProjectId) return false;
    if (filterCategoryId && t.categoryId !== filterCategoryId) return false;
    if (filterTagId && !t.tagIds.includes(filterTagId)) return false;
    if (
      normalizedQ &&
      !t.title.toLowerCase().includes(normalizedQ) &&
      !t.description.toLowerCase().includes(normalizedQ)
    ) {
      return false;
    }
    return true;
  });

  const filteredIds = new Set(filteredTasks.map((t) => t.id));
  const rootTasks = filteredTasks.filter((t) => !t.parentId || !filteredIds.has(t.parentId));
  const subtasksOf = (id: string) => filteredTasks.filter((t) => t.parentId === id);

  const projectById = new Map(projects.map((p) => [p.id, p]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const tagById = new Map(tags.map((tg) => [tg.id, tg]));

  function renderTaskRow(task: TaskDto, isSubtask = false) {
    const isCompleted = task.status === "completed";
    const project = task.projectId ? projectById.get(task.projectId) : undefined;
    const category = task.categoryId ? categoryById.get(task.categoryId) : undefined;
    const children = isSubtask ? [] : subtasksOf(task.id);

    return (
      <li
        key={task.id}
        className={`flex flex-col gap-2 rounded-lg border border-line bg-surface p-3 ${
          isSubtask ? "ml-6 border-l-2 border-l-accent" : ""
        }`}
      >
        {editingId === task.id ? (
          <form
            onSubmit={(e) => void handleSaveEdit(e, task.id)}
            className="grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label
                htmlFor={`edit-task-title-${task.id}`}
                className="text-xs font-medium text-ink"
              >
                Título
              </label>
              <input
                id={`edit-task-title-${task.id}`}
                type="text"
                required
                maxLength={160}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-ink"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`edit-task-priority-${task.id}`}
                className="text-xs font-medium text-ink"
              >
                Prioridad
              </label>
              <select
                id={`edit-task-priority-${task.id}`}
                value={editPriority}
                onChange={(e) => setEditPriority(Number(e.target.value) as TaskPriority)}
                className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-ink"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {taskPriorityLabel(p)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1 sm:col-span-3">
              <label htmlFor={`edit-task-desc-${task.id}`} className="text-xs font-medium text-ink">
                Descripción
              </label>
              <input
                id={`edit-task-desc-${task.id}`}
                type="text"
                maxLength={2000}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-ink"
              />
            </div>
            <div className="flex items-center gap-2 sm:col-span-3">
              <Button type="submit" disabled={busy}>
                Guardar
              </Button>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink"
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  aria-label={
                    isCompleted ? `Reabrir tarea ${task.title}` : `Completar tarea ${task.title}`
                  }
                  onClick={() =>
                    void handlePatchTask(task.id, {
                      status: isCompleted ? "pending" : "completed",
                    })
                  }
                  className="rounded border border-line bg-surface px-2 py-0.5 text-xs font-medium text-ink hover:bg-surface-alt"
                >
                  {isCompleted ? "Reabrir" : "Completar"}
                </button>
                <p
                  className={`text-sm font-medium ${
                    isCompleted ? "text-muted line-through" : "text-ink"
                  }`}
                >
                  {task.title}
                </p>
                <span className="rounded border border-line px-1.5 py-0.5 text-xs text-muted">
                  {taskPriorityLabel(task.priority)}
                </span>
              </div>

              {task.description ? <p className="text-xs text-muted">{task.description}</p> : null}

              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                {project ? <span>Proyecto: {project.name}</span> : null}
                {category ? <span>Categoría: {category.name}</span> : null}
                {task.dueAt ? <span>Vence: {task.dueAt.slice(0, 10)}</span> : null}
                {task.tagIds.map((tid) => {
                  const tg = tagById.get(tid);
                  return tg ? (
                    <span
                      key={tid}
                      className="rounded-full border border-line px-2 py-0.5 text-xs text-ink"
                    >
                      #{tg.name}
                    </span>
                  ) : null;
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={`task-status-${task.id}`} className="sr-only">
                Estado de {task.title}
              </label>
              <select
                id={`task-status-${task.id}`}
                value={task.status}
                disabled={busy}
                onChange={(e) =>
                  void handlePatchTask(task.id, { status: e.target.value as TaskStatus })
                }
                className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
              >
                {TASK_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {taskStatusLabel(st)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                aria-label={`Editar tarea ${task.title}`}
                onClick={() => startEdit(task)}
                className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
              >
                Editar
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`Borrar tarea ${task.title}`}
                onClick={() => void handleDeleteTask(task.id)}
                className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger/10"
              >
                Borrar
              </button>
            </div>
          </div>
        )}

        {children.length > 0 ? (
          <ul className="mt-2 flex flex-col gap-2" aria-label={`Subtareas de ${task.title}`}>
            {children.map((sub) => renderTaskRow(sub, true))}
          </ul>
        ) : null}
      </li>
    );
  }

  return (
    <section
      id="org-panel-tasks"
      role="tabpanel"
      aria-labelledby="org-tab-tasks"
      className="flex flex-col gap-4"
    >
      <form
        onSubmit={(e) => void handleCreateTask(e)}
        className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-task-title" className="text-xs font-medium text-ink">
            Título de la tarea
          </label>
          <input
            id="org-task-title"
            type="text"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Pedir presupuesto de iluminación"
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-task-desc" className="text-xs font-medium text-ink">
            Descripción de la tarea (opcional)
          </label>
          <input
            id="org-task-desc"
            type="text"
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Detalles o pasos"
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-task-priority" className="text-xs font-medium text-ink">
            Prioridad
          </label>
          <select
            id="org-task-priority"
            value={priority}
            onChange={(e) => setPriority(Number(e.target.value) as TaskPriority)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {taskPriorityLabel(p)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-task-due" className="text-xs font-medium text-ink">
            Fecha de vencimiento (opcional)
          </label>
          <input
            id="org-task-due"
            type="date"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-task-project" className="text-xs font-medium text-ink">
            Proyecto (opcional)
          </label>
          <select
            id="org-task-project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">Sin proyecto</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-task-category" className="text-xs font-medium text-ink">
            Categoría (opcional)
          </label>
          <select
            id="org-task-category"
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

        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor="org-task-parent" className="text-xs font-medium text-ink">
            Tarea padre / subtarea de (opcional)
          </label>
          <select
            id="org-task-parent"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">Tarea principal</option>
            {tasks
              .filter((t) => !t.parentId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
          </select>
        </div>

        {tags.length > 0 ? (
          <fieldset className="flex flex-wrap gap-2 sm:col-span-2">
            <legend className="mb-1 text-xs font-medium text-ink">Etiquetas</legend>
            {tags.map((tg) => {
              const checked = selectedTagIds.includes(tg.id);
              return (
                <label
                  key={tg.id}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleTagSelection(tg.id)}
                  />
                  <span>#{tg.name}</span>
                </label>
              );
            })}
          </fieldset>
        ) : null}

        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" disabled={busy}>
            Crear tarea
          </Button>
        </div>
      </form>

      {/* Filtros en vivo */}
      <div
        aria-label="Filtros de tareas"
        className="grid grid-cols-1 gap-2 rounded-lg border border-line bg-surface p-3 sm:grid-cols-3"
      >
        <div className="flex flex-col gap-1 sm:col-span-3">
          <label htmlFor="org-task-search" className="text-xs font-medium text-ink">
            Buscar tareas
          </label>
          <input
            id="org-task-search"
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Filtrar por título o descripción…"
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-filter-status" className="text-xs font-medium text-ink">
            Filtrar por estado
          </label>
          <select
            id="org-filter-status"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as "" | TaskStatus)}
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
          >
            <option value="">Todos los estados</option>
            {TASK_STATUSES.map((st) => (
              <option key={st} value={st}>
                {taskStatusLabel(st)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-filter-priority" className="text-xs font-medium text-ink">
            Filtrar por prioridad
          </label>
          <select
            id="org-filter-priority"
            value={String(filterPriority)}
            onChange={(e) => setFilterPriority(e.target.value)}
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
          >
            <option value="">Todas las prioridades</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={String(p)}>
                {taskPriorityLabel(p)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-filter-project" className="text-xs font-medium text-ink">
            Filtrar por proyecto
          </label>
          <select
            id="org-filter-project"
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
          >
            <option value="">Todos los proyectos</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-filter-category" className="text-xs font-medium text-ink">
            Filtrar por categoría
          </label>
          <select
            id="org-filter-category"
            value={filterCategoryId}
            onChange={(e) => setFilterCategoryId(e.target.value)}
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
          >
            <option value="">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="org-filter-tag" className="text-xs font-medium text-ink">
            Filtrar por etiqueta
          </label>
          <select
            id="org-filter-tag"
            value={filterTagId}
            onChange={(e) => setFilterTagId(e.target.value)}
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
          >
            <option value="">Todas las etiquetas</option>
            {tags.map((tg) => (
              <option key={tg.id} value={tg.id}>
                #{tg.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {rootTasks.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
          No hay tareas que coincidan con los filtros actuales.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">{rootTasks.map((task) => renderTaskRow(task))}</ul>
      )}
    </section>
  );
}
