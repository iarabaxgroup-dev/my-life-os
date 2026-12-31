"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/ui/components/button";
import type { TaskDto } from "@/modules/tasks/schema-types";
import type { ReminderDto } from "@/modules/reminders/schema-types";
import type { CalendarEventDto } from "@/modules/calendar/schema-types";
import type { GoalDto } from "@/modules/goals/schema-types";
import type { HabitDto } from "@/modules/habits/schema-types";
import { CalendarTab } from "./calendar-tab";
import { GoalsTab } from "./goals-tab";
import { HabitsTab } from "./habits-tab";
import { RemindersTab } from "./reminders-tab";
import { TasksTab } from "./tasks-tab";
import {
  CATEGORY_MODULES,
  PROJECT_STATUSES,
  type CategoryDto,
  type CategoryModule,
  type ProjectDto,
  type ProjectStatus,
  type TagDto,
} from "@/modules/organization/schema-types";

function moduleLabel(mod: CategoryModule): string {
  switch (mod) {
    case "general":
      return "General";
    case "tasks":
      return "Tareas";
    case "calendar":
      return "Calendario";
    case "habits":
      return "Hábitos";
    case "goals":
      return "Objetivos";
    case "notes":
      return "Notas";
    case "finance":
      return "Finanzas";
  }
}

function statusLabel(st: ProjectStatus): string {
  switch (st) {
    case "active":
      return "Activo";
    case "paused":
      return "En pausa";
    case "completed":
      return "Completado";
    case "archived":
      return "Archivado";
  }
}

type ActiveTab =
  "projects" | "tasks" | "reminders" | "calendar" | "habits" | "goals" | "categories" | "tags";

export interface OrganizationPanelProps {
  initialProjects: ProjectDto[];
  initialCategories: CategoryDto[];
  initialTags: TagDto[];
  initialTasks: TaskDto[];
  initialReminders: ReminderDto[];
  initialEvents: CalendarEventDto[];
  initialHabits: HabitDto[];
  initialGoals: GoalDto[];
}

export function OrganizationPanel({
  initialProjects,
  initialCategories,
  initialTags,
  initialTasks,
  initialReminders,
  initialEvents,
  initialHabits,
  initialGoals,
}: OrganizationPanelProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("projects");
  const [projects, setProjects] = useState<ProjectDto[]>(initialProjects);
  const [categories, setCategories] = useState<CategoryDto[]>(initialCategories);
  const [tags, setTags] = useState<TagDto[]>(initialTags);
  const [tasks, setTasks] = useState<TaskDto[]>(initialTasks);
  const [reminders, setReminders] = useState<ReminderDto[]>(initialReminders);
  const [events, setEvents] = useState<CalendarEventDto[]>(initialEvents);
  const [habits, setHabits] = useState<HabitDto[]>(initialHabits);
  const [goals, setGoals] = useState<GoalDto[]>(initialGoals);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Project form
  const [projName, setProjName] = useState("");
  const [projDescription, setProjDescription] = useState("");
  const [projColor, setProjColor] = useState("#6366f1");
  const [projDueDate, setProjDueDate] = useState("");

  // Category form
  const [catName, setCatName] = useState("");
  const [catModule, setCatModule] = useState<CategoryModule>("tasks");
  const [catColor, setCatColor] = useState("#3b82f6");
  const [catIcon, setCatIcon] = useState("folder");

  // Tag form
  const [tagName, setTagName] = useState("");

  async function handleCreateProject(e: FormEvent) {
    e.preventDefault();
    const trimmed = projName.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "myos" },
        body: JSON.stringify({
          name: trimmed,
          description: projDescription.trim(),
          color: projColor,
          ...(projDueDate ? { dueDate: projDueDate } : {}),
        }),
      });
      const data = (await res.json()) as { project?: ProjectDto; error?: { message?: string } };
      if (!res.ok || !data.project) {
        setError(data.error?.message ?? "No se pudo crear el proyecto.");
        return;
      }
      setProjects((prev) => [data.project!, ...prev]);
      setProjName("");
      setProjDescription("");
      setProjDueDate("");
    } catch {
      setError("Error de red al crear el proyecto.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateProjectStatus(projectId: string, status: ProjectStatus) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Requested-With": "myos" },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as { project?: ProjectDto; error?: { message?: string } };
      if (!res.ok || !data.project) {
        setError(data.error?.message ?? "No se pudo actualizar el proyecto.");
        return;
      }
      setProjects((prev) => prev.map((p) => (p.id === projectId ? data.project! : p)));
    } catch {
      setError("Error de red al actualizar el proyecto.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "X-Requested-With": "myos" },
      });
      if (!res.ok) {
        setError("No se pudo eliminar el proyecto.");
        return;
      }
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
    } catch {
      setError("Error de red al eliminar el proyecto.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateCategory(e: FormEvent) {
    e.preventDefault();
    const trimmed = catName.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "myos" },
        body: JSON.stringify({
          name: trimmed,
          module: catModule,
          color: catColor,
          icon: catIcon.trim() || "folder",
        }),
      });
      const data = (await res.json()) as { category?: CategoryDto; error?: { message?: string } };
      if (!res.ok || !data.category) {
        setError(data.error?.message ?? "No se pudo crear la categoría.");
        return;
      }
      setCategories((prev) =>
        [...prev, data.category!].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setCatName("");
    } catch {
      setError("Error de red al crear la categoría.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCategory(categoryId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/categories/${categoryId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "X-Requested-With": "myos" },
      });
      if (!res.ok) {
        setError("No se pudo eliminar la categoría.");
        return;
      }
      setCategories((prev) => prev.filter((c) => c.id !== categoryId));
    } catch {
      setError("Error de red al eliminar la categoría.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTag(e: FormEvent) {
    e.preventDefault();
    const trimmed = tagName.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "myos" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await res.json()) as { tag?: TagDto; error?: { message?: string } };
      if (!res.ok || !data.tag) {
        setError(data.error?.message ?? "No se pudo crear la etiqueta.");
        return;
      }
      setTags((prev) => [...prev, data.tag!].sort((a, b) => a.name.localeCompare(b.name)));
      setTagName("");
    } catch {
      setError("Error de red al crear la etiqueta.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTag(tagId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/tags/${tagId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "X-Requested-With": "myos" },
      });
      if (!res.ok) {
        setError("No se pudo eliminar la etiqueta.");
        return;
      }
      setTags((prev) => prev.filter((t) => t.id !== tagId));
    } catch {
      setError("Error de red al eliminar la etiqueta.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Organización</h1>
        <p className="text-sm text-muted">
          Gestiona tus proyectos, categorías por módulo y etiquetas del espacio activo.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="Secciones de organización"
        className="flex flex-wrap gap-2 border-b border-line pb-3"
      >
        {(
          [
            { id: "projects", label: `Proyectos (${projects.length})` },
            { id: "tasks", label: `Tareas (${tasks.length})` },
            { id: "reminders", label: `Recordatorios (${reminders.length})` },
            { id: "calendar", label: `Calendario (${events.length})` },
            { id: "habits", label: `Hábitos (${habits.filter((h) => !h.archivedAt).length})` },
            { id: "goals", label: `Objetivos (${goals.length})` },
            { id: "categories", label: `Categorías (${categories.length})` },
            { id: "tags", label: `Etiquetas (${tags.length})` },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`org-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`org-panel-${tab.id}`}
              onClick={() => {
                setActiveTab(tab.id);
                setError(null);
              }}
              className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
                selected
                  ? "border-accent bg-accent text-on-accent"
                  : "border-line bg-surface text-ink hover:bg-surface-alt"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      {activeTab === "projects" ? (
        <section
          id="org-panel-projects"
          role="tabpanel"
          aria-labelledby="org-tab-projects"
          className="flex flex-col gap-4"
        >
          <form
            onSubmit={handleCreateProject}
            className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2"
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="org-project-name" className="text-xs font-medium text-ink">
                Nombre del proyecto
              </label>
              <input
                id="org-project-name"
                type="text"
                required
                maxLength={80}
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                placeholder="Ej. Reforma cocina"
                className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="org-project-due" className="text-xs font-medium text-ink">
                Fecha límite (opcional)
              </label>
              <input
                id="org-project-due"
                type="date"
                value={projDueDate}
                onChange={(e) => setProjDueDate(e.target.value)}
                className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="flex flex-col gap-1 sm:col-span-2">
              <label htmlFor="org-project-desc" className="text-xs font-medium text-ink">
                Descripción (opcional)
              </label>
              <input
                id="org-project-desc"
                type="text"
                maxLength={500}
                value={projDescription}
                onChange={(e) => setProjDescription(e.target.value)}
                placeholder="Objetivo o notas breves"
                className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="flex items-end justify-between gap-3 sm:col-span-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="org-project-color" className="text-xs font-medium text-ink">
                  Color
                </label>
                <input
                  id="org-project-color"
                  type="color"
                  value={projColor}
                  onChange={(e) => setProjColor(e.target.value)}
                  className="h-9 w-16 cursor-pointer rounded border border-line bg-surface p-1"
                />
              </div>
              <Button type="submit" disabled={busy}>
                Crear proyecto
              </Button>
            </div>
          </form>

          {projects.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
              Aún no tienes proyectos creados.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {projects.map((project) => (
                <li
                  key={project.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-1 h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: project.color }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{project.name}</p>
                      {project.description ? (
                        <p className="text-xs text-muted">{project.description}</p>
                      ) : null}
                      {project.dueDate ? (
                        <p className="text-xs text-muted">
                          Fecha límite: {project.dueDate.slice(0, 10)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label htmlFor={`project-status-${project.id}`} className="sr-only">
                      Estado de {project.name}
                    </label>
                    <select
                      id={`project-status-${project.id}`}
                      value={project.status}
                      disabled={busy}
                      onChange={(e) =>
                        void handleUpdateProjectStatus(project.id, e.target.value as ProjectStatus)
                      }
                      className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink"
                    >
                      {PROJECT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {statusLabel(st)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Borrar proyecto ${project.name}`}
                      onClick={() => void handleDeleteProject(project.id)}
                      className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger/10"
                    >
                      Borrar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {activeTab === "tasks" ? (
        <TasksTab
          tasks={tasks}
          projects={projects}
          categories={categories}
          tags={tags}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onTasksChange={setTasks}
        />
      ) : null}

      {activeTab === "reminders" ? (
        <RemindersTab
          reminders={reminders}
          tasks={tasks}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onRemindersChange={setReminders}
        />
      ) : null}

      {activeTab === "calendar" ? (
        <CalendarTab
          events={events}
          categories={categories}
          tasks={tasks}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onEventsChange={setEvents}
        />
      ) : null}

      {activeTab === "habits" ? (
        <HabitsTab
          habits={habits}
          categories={categories}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onHabitsChange={setHabits}
        />
      ) : null}

      {activeTab === "goals" ? (
        <GoalsTab
          goals={goals}
          categories={categories}
          tasks={tasks}
          projects={projects}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onGoalsChange={setGoals}
        />
      ) : null}

      {activeTab === "categories" ? (
        <section
          id="org-panel-categories"
          role="tabpanel"
          aria-labelledby="org-tab-categories"
          className="flex flex-col gap-4"
        >
          <form
            onSubmit={handleCreateCategory}
            className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2"
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="org-category-name" className="text-xs font-medium text-ink">
                Nombre de la categoría
              </label>
              <input
                id="org-category-name"
                type="text"
                required
                maxLength={60}
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Ej. Trabajo"
                className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="org-category-module" className="text-xs font-medium text-ink">
                Módulo
              </label>
              <select
                id="org-category-module"
                value={catModule}
                onChange={(e) => setCatModule(e.target.value as CategoryModule)}
                className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
              >
                {CATEGORY_MODULES.map((mod) => (
                  <option key={mod} value={mod}>
                    {moduleLabel(mod)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="org-category-icon" className="text-xs font-medium text-ink">
                Icono
              </label>
              <input
                id="org-category-icon"
                type="text"
                maxLength={32}
                value={catIcon}
                onChange={(e) => setCatIcon(e.target.value)}
                placeholder="folder"
                className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="org-category-color" className="text-xs font-medium text-ink">
                  Color
                </label>
                <input
                  id="org-category-color"
                  type="color"
                  value={catColor}
                  onChange={(e) => setCatColor(e.target.value)}
                  className="h-9 w-16 cursor-pointer rounded border border-line bg-surface p-1"
                />
              </div>
              <Button type="submit" disabled={busy}>
                Crear categoría
              </Button>
            </div>
          </form>

          {categories.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
              Aún no tienes categorías creadas.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {categories.map((category) => (
                <li
                  key={category.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: category.color }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{category.name}</p>
                      <p className="text-xs text-muted">
                        {moduleLabel(category.module)} · {category.icon}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Borrar categoría ${category.name}`}
                    onClick={() => void handleDeleteCategory(category.id)}
                    className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger/10"
                  >
                    Borrar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {activeTab === "tags" ? (
        <section
          id="org-panel-tags"
          role="tabpanel"
          aria-labelledby="org-tab-tags"
          className="flex flex-col gap-4"
        >
          <form
            onSubmit={handleCreateTag}
            className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-4"
          >
            <div className="flex min-w-[200px] flex-1 flex-col gap-1">
              <label htmlFor="org-tag-name" className="text-xs font-medium text-ink">
                Nombre de la etiqueta
              </label>
              <input
                id="org-tag-name"
                type="text"
                required
                maxLength={40}
                value={tagName}
                onChange={(e) => setTagName(e.target.value)}
                placeholder="Ej. urgente"
                className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
            <Button type="submit" disabled={busy}>
              Crear etiqueta
            </Button>
          </form>

          {tags.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
              Aún no tienes etiquetas creadas.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <li
                  key={tag.id}
                  className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                >
                  <span>#{tag.name}</span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Borrar etiqueta ${tag.name}`}
                    onClick={() => void handleDeleteTag(tag.id)}
                    className="rounded px-1 text-xs font-medium text-danger hover:bg-danger/10"
                  >
                    Borrar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
