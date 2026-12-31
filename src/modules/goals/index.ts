export {
  GOAL_LINK_ENTITY_TYPES,
  GOAL_PROGRESS_MODES,
  GOAL_STATUSES,
  type GoalDto,
  type GoalLinkDto,
  type GoalLinkEntityType,
  type GoalProgressBreakdown,
  type GoalProgressMode,
  type GoalStatus,
} from "./schema-types";
export { computeGoalProgress, type ComputableTaskInput } from "./progress";
export {
  createGoalLinkSchema,
  createGoalSchema,
  goalIdParamSchema,
  goalLinkIdParamSchema,
  listGoalsQuerySchema,
  updateGoalSchema,
  type CreateGoalInput,
  type CreateGoalLinkInput,
  type ListGoalsQuery,
  type UpdateGoalInput,
} from "./schema";
export {
  createGoal,
  createGoalLink,
  deleteGoal,
  deleteGoalLink,
  getGoalById,
  listGoals,
  updateGoal,
  type GoalAuditContext,
} from "./service";
