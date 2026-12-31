import type { GoalProgressBreakdown, GoalProgressMode } from "./schema-types";

export interface ComputableTaskInput {
  id: string;
  status: string;
  deletedAt: Date | null;
}

/**
 * Cálculo puro y determinista del progreso de un objetivo:
 * - Deduplica tareas por `id` (si una tarea está vinculada directamente y también pertenece a un proyecto vinculado).
 * - Excluye tareas borradas (`deletedAt !== null`).
 * - En modo `MANUAL` devuelve `manualProgress` acotado a `[0, 100]`.
 * - En modo `AUTO` devuelve `0` si no hay tareas computables, o `Math.round((completedCount / totalCount) * 100)`.
 */
export function computeGoalProgress(
  progressMode: GoalProgressMode,
  manualProgress: number,
  tasks: readonly ComputableTaskInput[],
): GoalProgressBreakdown {
  const uniqueTasks = new Map<string, ComputableTaskInput>();
  for (const t of tasks) {
    if (t.deletedAt !== null) continue;
    if (!uniqueTasks.has(t.id)) {
      uniqueTasks.set(t.id, t);
    }
  }

  let completedCount = 0;
  for (const t of uniqueTasks.values()) {
    if (t.status === "completed") {
      completedCount += 1;
    }
  }
  const totalCount = uniqueTasks.size;

  if (progressMode === "MANUAL") {
    const clamped = Math.min(100, Math.max(0, Math.round(manualProgress)));
    return { progress: clamped, completedCount, totalCount };
  }

  const progress = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  return { progress, completedCount, totalCount };
}
