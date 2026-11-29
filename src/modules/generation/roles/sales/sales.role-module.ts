import {
  RoleModule,
  TaskPatternTypeDefinition,
} from '../role-module.interface';
import { InterfaceType } from '../interface-type';
import { RoleCategory } from '../role-category.enum';
import { withCaseFileOption } from '../case-file-option';

/** Sales's task-pattern-type keys, given literal typing here so this module and its call
 *  sites get autocomplete/typo-safety — kept local to sales rather than a shared cross-role
 *  enum, since each role owns and grows its own key set independently (doc Section 2.3). */
export enum SalesTaskType {
  COLD_OUTREACH_EMAIL = 'COLD_OUTREACH_EMAIL',
  OBJECTION_HANDLING_WRITTEN = 'OBJECTION_HANDLING_WRITTEN',
  PIPELINE_PRIORITIZATION = 'PIPELINE_PRIORITIZATION',
  CLOSING_NEGOTIATION_SITUATIONAL = 'CLOSING_NEGOTIATION_SITUATIONAL',
  ACCOUNT_PLANNING = 'ACCOUNT_PLANNING',
  INBOX_PRIORITIZATION = 'INBOX_PRIORITIZATION',
}

/**
 * MVP scope: all 5 text-native categories from the companion Sales doc (Section 5's
 * recommended scope; "build first" vs. "defer" was a validation-sequencing suggestion, not
 * an architectural constraint — building all 5 now since they're equally text-native).
 * Section 3's conversational categories (live cold-call/discovery/negotiation roleplay) are
 * explicitly out of scope — they need a different, multi-turn generation/grading architecture
 * and a chat/message-thread interface type that doesn't exist yet.
 */
const salesTaskPatternTypes: TaskPatternTypeDefinition[] = [
  {
    key: SalesTaskType.COLD_OUTREACH_EMAIL,
    label: 'Cold outreach / prospecting email',
    openEndedComponentType: 'DRAFTED_COMMUNICATION',
    description:
      'Cold email to a target persona that pitches the product from the profile and product context given.',
    interfaceType: InterfaceType.RICH_TEXT_COMPOSER,
    realities: { defaultDurationMinutes: 7 },
  },
  {
    key: SalesTaskType.OBJECTION_HANDLING_WRITTEN,
    label: 'Objection handling (written response)',
    openEndedComponentType: 'STAKEHOLDER_PUSHBACK_RESPONSE',
    description:
      "Written reply to a prospect's specific objection (price, competitor, timing or skepticism).",
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 6 },
  },
  {
    key: SalesTaskType.PIPELINE_PRIORITIZATION,
    label: 'Pipeline / lead prioritization',
    objectiveComponentType: 'CLASSIFICATION',
    openEndedComponentType: 'WRITTEN_JUSTIFICATION',
    description:
      'CRM lead table (stage, days since last contact, deal size) to sort into priority buckets by a ranking rule the scenario states, such as stage order then deal size, plus a justification of the top picks. Six to eight leads.',
    interfaceType: InterfaceType.TABLE_VIEW_RESPONSE_PANEL,
    realities: { defaultDurationMinutes: 8 },
  },
  {
    key: SalesTaskType.CLOSING_NEGOTIATION_SITUATIONAL,
    label: 'Closing / negotiation situational judgment',
    openEndedComponentType: 'WRITTEN_JUSTIFICATION',
    description:
      'Mid-negotiation situation, such as a late discount request or a prospect gone quiet, where the candidate says how they would respond.',
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 7 },
  },
  {
    key: SalesTaskType.ACCOUNT_PLANNING,
    label: 'Account planning / strategic prioritization',
    openEndedComponentType: 'INTERPRETATION_ANALYSIS',
    description:
      'Account plan for a named target account: stakeholders, sequencing of the approach and strategy. The most senior, AE-style task.',
    interfaceType: InterfaceType.RICH_TEXT_COMPOSER,
    realities: { defaultDurationMinutes: 10 },
  },
  {
    key: SalesTaskType.INBOX_PRIORITIZATION,
    label: 'Inbox / workload prioritization',
    objectiveComponentType: 'PRIORITY_RANKING',
    openEndedComponentType: 'WRITTEN_JUSTIFICATION',
    description:
      "Morning inbox of competing requests to rank by priority, then explain the top choice. The scenario carries each item's signals (deadlines, revenue at risk, stakeholder seniority); the ranked items are short names.",
    interfaceType: InterfaceType.TEXT_AREA,
    realities: { defaultDurationMinutes: 7 },
  },
];

export const SalesRoleModule: RoleModule = {
  categoryKeys: [RoleCategory.SALES],

  extraction: {
    categorySubDomainGuidance:
      'Sales sub-domains map to sub-roles — SDR/BDR (prospecting-focused), AE (closing-focused), ' +
      'or account executive (closing-focused) — extract the specific sub-role implied by the ' +
      'job description (e.g. "Sales > SDR") when the description supports it, not just "Sales" alone.',
    intentFramingGuidance:
      'Sales intent centers on skills like prospecting and outreach effectiveness, objection ' +
      'handling, deal/pipeline judgment, negotiation and deal-value protection, and stakeholder ' +
      'awareness — which of these matters most depends on the sub-role (SDR vs. AE).',
    expectedTaskGuidance:
      'Sales is primarily conversational/situational rather than static/data-based: the candidate ' +
      'reacts to a persona, an objection, or a live situation. Restrict expected tasks to the ' +
      'text-native forms this module supports — a written deliverable, a single written response ' +
      'to described context, or a data table plus written response — never a live, multi-turn ' +
      'conversational exercise.',
  },

  allowedTaskPatternTypes: salesTaskPatternTypes.map(withCaseFileOption),

  criticChecks: {},
};
