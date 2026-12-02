import { z } from 'zod';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { withGeminiSafeStructuredOutput } from '../../ai/gemini-structured-output.util';
import { formatCategory } from './category-routing';
import { OTHER_INDUSTRY } from './industries';
import type { RoleOptions } from './role-options';

/**
 * Shared role inference for job parsing and generation. Each call reads the posting independently,
 * so results can vary; the saved employer-selected role controls generation routing.
 *
 * The industry is picked from the current list (supported industries plus those already generated),
 * so every job shares the same top level. The sub-role is free text.
 */

/** The industries the classifier may choose from. A single entry fixes the industry. */
export type RoleInferenceOptions = Pick<RoleOptions, 'industries'>;

/**
 * The industry and sub-role fields. Built per call because the industry list grows; the list always
 * ends with "Other", so it is never empty. Shared by the parse call and the generation classifier.
 */
export function roleFieldsSchema(industries: string[]) {
  return z.object({
    industry: z
      .enum(industries as [string, ...string[]])
      .describe('The industry from the provided list that matches the described work.'),
    subRole: z
      .string()
      .max(80)
      .describe('A 2-4 word name for the specific work, in the posting\'s terms.'),
  });
}

/** The classifier output: the role fields plus a rationale for the logs. */
export function roleInferenceSchema(industries: string[]) {
  return roleFieldsSchema(industries).extend({
    rationale: z
      .string()
      .describe('One sentence: the work the posting describes (responsibilities, tools, outputs) that decided the role.'),
  });
}

/** The inferred role as stored ("Industry > Sub-role") with the rationale for the logs. */
export interface RoleInference {
  role: string;
  rationale: string;
}

export interface InferRoleInput {
  jobDescription: string;
  requiredSkills: string[];
  /** The role the employer chose on the form, if any. Its industry is kept; see resolveCategory. */
  chosenRole: string | null;
  roleOptions: RoleInferenceOptions;
}

/** Sends only the industry names; sub-roles are free text, so no existing sub-roles are sent. */
export function roleInferenceInstructions(roleOptions: RoleInferenceOptions): string {
  return `Classify the job by the work its description covers: responsibilities, tools, skills and outputs.
The title alone is not enough. "Customer Success Manager" can mean support work or sales work, so decide from the described work.

Industry: pick the one from this list that matches the described work: ${roleOptions.industries.join(', ')}.
Use "${OTHER_INDUSTRY}" when the work fits none of them.

Sub-role: a 2-4 word name for the specific work, in the posting's terms.`;
}

/** Asks the model for the job's industry and sub-role, and returns them as one stored category. */
export async function inferRole(model: BaseChatModel, input: InferRoleInput): Promise<RoleInference> {
  const structured = withGeminiSafeStructuredOutput(
    model,
    roleInferenceSchema(input.roleOptions.industries),
  );
  const { industry, subRole, rationale } = await structured.invoke([
    new SystemMessage(roleInferenceInstructions(input.roleOptions)),
    new HumanMessage(
      JSON.stringify({
        jobDescription: input.jobDescription,
        requiredSkills: input.requiredSkills,
        chosenRole: input.chosenRole,
      }),
    ),
  ]);
  return { role: formatCategory(industry, subRole), rationale };
}
