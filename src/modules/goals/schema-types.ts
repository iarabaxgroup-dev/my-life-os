export const GOAL_STATUSES = ["active", "completed", "paused", "archived"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const GOAL_PROGRESS_MODES = ["MANUAL", "AUTO"] as const;
export type GoalProgressMode = (typeof GOAL_PROGRESS_MODES)[number];

export const GOAL_LINK_ENTITY_TYPES = ["task", "project"] as const;
export type GoalLinkEntityType = (typeof GOAL_LINK_ENTITY_TYPES)[number];

export interface GoalProgressBreakdown {
  progress: number;
  completedCount: number;
  totalCount: number;
}

export interface GoalLinkDto {
  id: string;
  goalId: string;
  entityType: GoalLinkEntityType;
  entityId: string;
  entityTitle: string | null;
  createdAt: string;
}

export interface GoalDto {
  id: string;
  spaceId: string;
  title: string;
  description: string;
  targetDate: string | null;
  status: GoalStatus;
  progressMode: GoalProgressMode;
  manualProgress: number;
  categoryId: string | null;
  createdAt: string;
  updatedAt: string;
  links: GoalLinkDto[];
  progress: number;
  completedCount: number;
  totalCount: number;
}
