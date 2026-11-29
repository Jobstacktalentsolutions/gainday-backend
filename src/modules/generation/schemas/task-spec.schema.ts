import { z } from 'zod';
import { wordLimitSchema, writtenWordLimitSchema } from '../roles/interface-type';
import { TASK_TITLE_DESCRIPTION } from './task-generation.schema';
import { structuredAnswerControl } from '../roles/presentation-capabilities';
import { objectiveInstruction } from '../utils/objective-instruction.util';
import type { ObjectiveComponentType } from '../roles/role-module.interface';

/**
 * Structured-output schema for a spec-backed task (see TaskSpecTemplate). The model writes the
 * text and the raw `data` inputs; the figures, table and answer key are derived from `data` in code.
 */
const QUESTION_PROMPT_BASE =
  'GitHub-flavored Markdown. The requirements of the deliverable only: the deliverable in one sentence, plus at most one constraint. Never state word counts, limits, or length rules; the platform shows the word limit. No tips.';

/**
 * A structured answer the platform gives no instruction for (such as entering a number) is part of the
 * deliverable, so the question asks for it; "the deliverable" alone reads as the written reply.
 */
function questionPromptDescription(objectiveType?: ObjectiveComponentType): string {
  if (!objectiveType || objectiveInstruction(objectiveType)) return QUESTION_PROMPT_BASE;
  return `${QUESTION_PROMPT_BASE} The deliverable includes the structured answer (${structuredAnswerControl(objectiveType)}), so the question asks for it as well as the written reply.`;
}

export const taskSpecSchema = (
  dataSchema: z.ZodType,
  openEndedComponentSchema: z.ZodTypeAny | null,
  requireWordLimit = false,
  objectiveType?: ObjectiveComponentType,
) =>
  z.object({
    title: z.string().describe(TASK_TITLE_DESCRIPTION),
    expectedDurationMinutes: z
      .number()
      .int()
      .min(2)
      .max(15)
      .describe(
        'Whole minutes the candidate needs, reading and answering. Never more than the task time budget.',
      ),
    wordLimit: requireWordLimit ? writtenWordLimitSchema : wordLimitSchema,
    scenarioDescription: z
      .string()
      .describe('GitHub-flavored Markdown. States no figures.'),
    questionPrompt: z
      .string()
      .describe(questionPromptDescription(objectiveType)),
    businessProblemDerived: z.boolean(),
    data: dataSchema.describe(
      'The raw inputs the table and answer key are derived from. Every figure the candidate needs goes here.',
    ),
    openEndedComponent: openEndedComponentSchema
      ? openEndedComponentSchema
      : z.null().describe('This task type has no open-ended component.'),
  });
