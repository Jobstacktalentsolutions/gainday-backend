import { SENIORITY } from '../../../../common/seniority';
import { resolveSeniority } from '../../task-text-rules';
import { buildGenericDomainRelevancePrompt } from '../../prompts/critic.prompt';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import {
  RelevanceCheckResult,
  RoleModule,
  TaskPatternTypeDefinition,
} from '../role-module.interface';
import { InterfaceType } from '../interface-type';
import { relevanceCheckSchema } from '../../schemas/critic-result.schema';
import { withGeminiSafeStructuredOutput } from '../../../ai/gemini-structured-output.util';

/**
 * Universal fallback module used when an employer enters a job title/category we have no
 * purpose-built role module for (e.g. Legal Counsel, Data Scientist, Marketing Ops, Product
 * Manager, Nurse, Graphic Designer, Executive Assistant, etc. — any unmodeled profession).
 *
 * This module trades content precision for coverage: it produces written-response tasks with
 * optional tables or case files. Instead of hardcoded per-domain guidance strings, its
 * extraction/generation prompts explicitly instruct the model to *reason out* what a genuine
 * on-the-job assessment for THIS specific unseen category should look like, using its own general
 * domain knowledge, rather than forcing the category into Finance/Sales-shaped content.
 *
 * Deliberately unregistered under any categoryKeys — RoleRegistry falls back to this instance
 * itself when no registered module matches, rather than this module claiming a key up front.
 */

export enum GenericTaskType {
  WRITTEN_JUSTIFICATION = 'WRITTEN_JUSTIFICATION',
  DRAFTED_COMMUNICATION = 'DRAFTED_COMMUNICATION',
  INTERPRETATION_ANALYSIS = 'INTERPRETATION_ANALYSIS',
  DATA_INTERPRETATION = 'DATA_INTERPRETATION',
  STAKEHOLDER_PUSHBACK_RESPONSE = 'STAKEHOLDER_PUSHBACK_RESPONSE',
  CLASSIFY_ITEMS = 'GENERIC_CLASSIFY_ITEMS',
  PRIORITIZE_ITEMS = 'GENERIC_PRIORITIZE_ITEMS',
  SEQUENCE_STEPS = 'GENERIC_SEQUENCE_STEPS',
  CHOOSE_ACTION = 'GENERIC_CHOOSE_ACTION',
  SELECT_ACTIONS = 'GENERIC_SELECT_ACTIONS',
}

// Reuses the exact same open-ended component types (and therefore the exact same
// OPEN_ENDED_COMPONENT_SCHEMAS / INTERFACE_SCHEMAS entries) Finance and Sales already use for
// their write-in-your-own-words tasks — no new schema, no new frontend interface, just a
// narrower slice of the existing taxonomy, with several ways to present supporting information.
// Quantitative answer keys stay in spec-backed modules where code derives the correct values.
const genericTaskPatternTypes: TaskPatternTypeDefinition[] = [
  {
    key: GenericTaskType.WRITTEN_JUSTIFICATION,
    label: 'Written justification',
    openEndedComponentType: 'WRITTEN_JUSTIFICATION',
    description:
      'Written justification of a decision or course of action already made in the scenario.',
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 7 },
  },
  {
    key: GenericTaskType.DRAFTED_COMMUNICATION,
    label: 'Drafted communication',
    openEndedComponentType: 'DRAFTED_COMMUNICATION',
    description:
      'Drafted message, summary or deliverable to a stakeholder.',
    interfaceType: InterfaceType.RICH_TEXT_COMPOSER,
    realities: { defaultDurationMinutes: 7 },
  },
  {
    key: GenericTaskType.INTERPRETATION_ANALYSIS,
    label: 'Interpretation / analysis',
    openEndedComponentType: 'INTERPRETATION_ANALYSIS',
    description:
      'Written interpretation of a situation and its supporting evidence.',
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 8 },
  },
  {
    key: GenericTaskType.DATA_INTERPRETATION,
    label: 'Data interpretation',
    openEndedComponentType: 'INTERPRETATION_ANALYSIS',
    description:
      'Small data set, such as a log, report extract or set of measurements, to read and interpret in writing. Only for roles whose work involves reading such data.',
    interfaceType: InterfaceType.CSV_DATA_PANEL,
    realities: { defaultDurationMinutes: 9 },
  },
  {
    key: GenericTaskType.STAKEHOLDER_PUSHBACK_RESPONSE,
    label: 'Stakeholder pushback response',
    openEndedComponentType: 'STAKEHOLDER_PUSHBACK_RESPONSE',
    description:
      'Written reply to a stakeholder raising pushback or an objection.',
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 6 },
  },
  {
    key: GenericTaskType.CLASSIFY_ITEMS,
    label: 'Classify items',
    objectiveComponentType: 'CLASSIFICATION',
    openEndedComponentType: 'WRITTEN_JUSTIFICATION',
    description:
      'Role-specific items to group into categories, then justify the choices. Provide enough evidence for the classifications.',
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 8 },
  },
  {
    key: GenericTaskType.PRIORITIZE_ITEMS,
    label: 'Prioritize items',
    objectiveComponentType: 'PRIORITY_RANKING',
    openEndedComponentType: 'WRITTEN_JUSTIFICATION',
    description:
      "Role-specific requests or actions to rank by priority, then explain the top choice. The scenario gives each item's signals (impact, urgency) once; the ranked items are short names.",
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 7 },
  },
  {
    key: GenericTaskType.SEQUENCE_STEPS,
    label: 'Sequence steps',
    objectiveComponentType: 'PROCEDURAL_SEQUENCING',
    openEndedComponentType: 'WRITTEN_JUSTIFICATION',
    description:
      'Steps of a role-specific procedure to arrange in the correct order, then explain a key dependency.',
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 7 },
  },
  {
    key: GenericTaskType.CHOOSE_ACTION,
    label: 'Choose an action',
    objectiveComponentType: 'SINGLE_BEST_ACTION',
    openEndedComponentType: 'WRITTEN_JUSTIFICATION',
    description:
      'Role-specific situation with several options: choose the best action and explain the decision. Give one clearly defensible best option.',
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 6 },
  },
  {
    key: GenericTaskType.SELECT_ACTIONS,
    label: 'Select actions',
    objectiveComponentType: 'MULTI_SELECT_UNDER_CONSTRAINT',
    openEndedComponentType: 'WRITTEN_JUSTIFICATION',
    description:
      'Distinct alternatives from which to select a fixed number of appropriate actions, then explain the choices. Make the correct set unambiguous from the evidence.',
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 7 },
  },
];

const genericInterfaces: [InterfaceType, ...InterfaceType[]] = [
  InterfaceType.TEXT_AREA,
  InterfaceType.RICH_TEXT_COMPOSER,
  InterfaceType.TABLE_VIEW_RESPONSE_PANEL,
  InterfaceType.CSV_DATA_PANEL,
  InterfaceType.CASE_FILE_TEXT_AREA,
  InterfaceType.CASE_FILE_RICH_TEXT_COMPOSER,
  InterfaceType.TABLE_VIEW_WITH_CHART,
];
const interactionInterfaces: [InterfaceType, ...InterfaceType[]] = [
  InterfaceType.TEXT_AREA,
  InterfaceType.CASE_FILE_TEXT_AREA,
  InterfaceType.CASE_FILE_RICH_TEXT_COMPOSER,
  InterfaceType.TABLE_VIEW_RESPONSE_PANEL,
];

export const GenericRoleModule: RoleModule = {
  categoryKeys: [],

  extraction: {
    categorySubDomainGuidance:
      'This category does not match one of our pre-built domain modules. Still extract a ' +
      'specific, meaningful sub-domain from the description (e.g. "Customer Support > Technical ' +
      'Troubleshooting", not just "Customer Support" alone) — specificity here is what lets task ' +
      'generation later target something real instead of a generic exercise.',
    intentFramingGuidance:
      'There is no pre-defined competency framework for this domain. Reason from your own general ' +
      'and industry-specific knowledge about what a genuinely competent person in THIS exact role ' +
      'would need to demonstrate day-to-day — the specific judgment calls, domain knowledge, and ' +
      'communication demands that separate a strong performer from a weak one in this field. Frame ' +
      'Intent around those concrete competencies, not generic soft skills like "communication" or ' +
      '"teamwork" that could describe any job.',
    expectedTaskGuidance:
      'Since this role has no pre-built task template, invent the kind of on-the-job situation a ' +
      'real practitioner in this exact domain would actually face — a written deliverable, a ' +
      'judgment call they must explain, or an analysis they must produce. Every expected task must ' +
      'be answerable in writing. Input can include a small table, CSV data set, or a case file with ' +
      'reference tabs, or a chart with a table, where appropriate. Do not assume a calculator. Favor tasks where the written ' +
      'answer is itself what reveals competence, since that is what a text response can actually ' +
      'assess well.',
  },

  allowedTaskPatternTypes: genericTaskPatternTypes.map((pattern) => ({
    ...pattern,
    allowedInterfaceTypes: pattern.objectiveComponentType
      ? interactionInterfaces
      : genericInterfaces,
    validateInteraction: !!pattern.objectiveComponentType,
    gradeInteractionWithModel: pattern.key === GenericTaskType.SELECT_ACTIONS,
  })),

  criticChecks: {
    // Un-curated domains carry more risk of could-be-any-job filler than a hand-tuned module, so
    // this is a light extra check on top of the Category/Intent check: it flags a task with no
    // connection to the situations the field deals with, technical or not, and nothing stricter.
    additionalRelevanceCheck: async (task, extraction, criticModel) => {
      // An Entry task is deliberately everyday, so a "generic filler" bar would reject it by design.
      // The main relevance check still applies.
      if (resolveSeniority(extraction.seniority) === SENIORITY.ENTRY) {
        return null;
      }
      const model = withGeminiSafeStructuredOutput(
        criticModel,
        relevanceCheckSchema,
      );

      const result = await model.invoke([
        new SystemMessage(
          buildGenericDomainRelevancePrompt(
            extraction.category,
            extraction.seniority,
          ),
        ),
        new HumanMessage(JSON.stringify({ extraction, task })),
      ]);

      return result as RelevanceCheckResult;
    },
  },
};
