import { DEFAULT_SIMULATION_TIME_LIMIT_MINUTES } from '../../../db/schema/simulations.schema';
import { getSeniorityPlanningGuidance } from './seniority.prompt';

export function buildPlanTasksPrompt(
  targetCount: number,
  allowedTypesCount: number,
  skillLevel?: string | null,
): string {
  const isConstrained = allowedTypesCount < targetCount;

  const constraintRules = isConstrained
    ? `CONSTRAINTS:
1. Only ${allowedTypesCount} task types exist for this role, but exactly ${targetCount} tasks are required.
2. You MUST use every available task type at least once.
3. For remaining slots, duplicate the task type(s) most crucial to this job. Give each duplicate a distinct scenario and briefDescription.
4. Each candidateId must be unique ("cand-1", "cand-2", ...).
5. Do not invent new task types.`
    : `CONSTRAINTS:
1. Every task must have a UNIQUE taskType from the allowed list (no duplicates).
2. Gear towards selecting taskTypes that are inline with the Job.
2. Each candidateId must be unique ("cand-1", "cand-2", ...).
3. Do not invent new task types.`;

  return [
    `Plan exactly ${targetCount} realistic simulation tasks for this role.`,
    `Together the tasks must fit in ${DEFAULT_SIMULATION_TIME_LIMIT_MINUTES} minutes, including reading and answering. Keep each focused on a manageable piece of work.`,
    'Choose work aligned with the stated Category, Intent, and Problem.',
    '',
    getSeniorityPlanningGuidance(skillLevel),
    '',
    constraintRules,
  ].join('\n');
}
