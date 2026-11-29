import { getSeniorityPlanningGuidance, getSeniorityReplacementFocus } from './seniority.prompt';

/** Asks for one candidate to replace a rejected one, from the types still eligible for this slot. */
export function buildReplacementCandidatePrompt(
  skillLevel: string | null | undefined,
  eligibleTypesDescription: string,
): string {
  return `Generate a single replacement candidate task for this role to replace a rejected candidate. ${getSeniorityReplacementFocus(skillLevel)}
The task must be highly aligned with the stated Category and Intent, and incorporate the business Problem if provided.\n${getSeniorityPlanningGuidance(skillLevel)}
Allowed task types (do not invent new types):
${eligibleTypesDescription}`;
}
