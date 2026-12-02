import {
  answerControls,
  presentationCapability,
} from '../roles/presentation-capabilities';
import { InterfaceType } from '../roles/interface-type';
import {
  INTERACTION,
  type ObjectiveComponentType,
  type TaskPatternTypeDefinition,
} from '../roles/role-module.interface';
import { textLimitsForSeniority } from '../task-text-rules';
import {
  hasReferenceMaterial,
  readingBudget,
  slotBudgetMinutes,
  writtenResponseLimit,
} from '../utils/task-budget.util';
import { objectiveInstruction } from '../utils/objective-instruction.util';
import {
  getSeniorityDataGuidance,
  getSeniorityGuidance,
} from './seniority.prompt';

/** What the evidence is for. The answer (a ranking, choice or recommendation) is the candidate's to produce. */
const EVIDENCE_RULE =
  "Reference material is the evidence the candidate reasons from, stated as facts; the ranking, choice or recommendation is the candidate's to produce.";

/** What a question may ask for, given the answer controls the screen offers. */
const CONTROL_FIT_RULE =
  "The question asks for each control listed and nothing beyond them: the structured answer, when one is listed, and the written reply, when a written field is listed. When the platform supplies no instruction for the structured answer (for example, entering a number), the question asks for it. The written part of the question asks for the candidate's reasoning once, in one reply. A placeholder, when there is one, invites only that written reply.";

/** Shared by the generate, flexible, spec and modify prompts so they cannot drift. */
const CANDIDATE_FACING_TEXT_RULES = `Candidate-facing fields (scenarioDescription, questionPrompt, interfacePayload):
- scenarioDescription: strictly the situation, facts, and stimulus, in at least two full sentences.
- questionPrompt: the deliverable, as concisely as possible, in one or two lines.
- interfacePayload: ${EVIDENCE_RULE}`;

const MARKDOWN_RULES = `Free-text fields are GitHub-flavored Markdown. Use lists, bold or italics only to present the
material itself (emails, line items, data), never HTML, and never to list what the answer should contain.`;

const NEWLINE = String.fromCharCode(10);

const TASK_SCOPE_RULE = `Keep the task to one focused piece of work. The structured answer and any written response should support the same objective. Do not add separate deliverables beyond what the task type requires.`;

const READABILITY_RULE = `Make the candidate-facing material easy to scan. Give the candidate only the facts the answer needs, each stated once and in the place it fits: the scenario, or the reference material when there is one. Use short labels to refer to material. Use a brief placeholder, not repeated instructions.`;

/** Whether a pattern's interfaces show reference material, for the reading allowance. */
const patternInterfaceTypes = (
  def: TaskPatternTypeDefinition,
): InterfaceType[] =>
  def.allowedInterfaceTypes ?? (def.interfaceType ? [def.interfaceType] : []);

/**
 * The platform starts the question with the answer control's instruction (see objective-instruction.util), so the
 * model writes only the written part. Without this it lists the items in the question and fills objectiveComponent
 * with instructions about how to answer.
 */
function structuredAnswerRule(
  objectiveType?: ObjectiveComponentType,
  fields = 'questionPrompt',
): string {
  return objectiveInstruction(objectiveType)
    ? `
The platform shows the items in objectiveComponent as a control the candidate works on, and starts the question with the control's instruction. objectiveComponent holds the things the candidate works on, such as the real leads, steps or options, each written out in full, and never the candidate's answer, a rank or a deliverable. Write ${fields} for the written part only, never listing the items or asking the candidate to enter them.`
    : '';
}

/** The word-limit range for the level, so the model picks a value from it and never does the arithmetic. */
function wordLimitRule(
  seniority: string | null | undefined,
  timeBudgetMinutes: number,
  readingTotal: number,
): string {
  const min = writtenResponseLimit(
    timeBudgetMinutes,
    readingTotal,
    seniority,
  ).max;
  const max = writtenResponseLimit(timeBudgetMinutes, 0, seniority).max;
  return `For a written answer, set wordLimit.max between ${min} and ${max}, and wordLimit.min about 40% of max.`;
}

const TIMING_AND_LIMITS_RULE = (
  seniority: string | null | undefined,
  timeBudgetMinutes: number = slotBudgetMinutes(),
  hasReference: boolean,
) => {
  const budget = readingBudget(timeBudgetMinutes, seniority, hasReference);
  const reference = hasReference
    ? `reference tabs, tables and options ${budget.reference}`
    : 'no reference material';
  return `Time and size:
- The task budget is ${timeBudgetMinutes} minutes, reading included. Set expectedDurationMinutes to the time this task needs, at most ${timeBudgetMinutes}.
- Words the candidate reads, at most ${budget.total}: scenario about ${budget.scenario}, question ${budget.question}, ${reference}.
- ${wordLimitRule(seniority, timeBudgetMinutes, budget.total)}
- Ask for the deliverable in one or two lines. No numbered or multi-part lists.`;
};

/** Feedback from a rejected attempt, in the words the critic used. Empty when there is none. */
export function revisionClause(notes: string[] | undefined): string {
  if (!notes || notes.length === 0) return '';
  return `

The previous attempt was rejected. Fix every one of these problems in this attempt: ${notes.join(' ')}`;
}

export function buildTaskGenerationPromptBase(
  seniority?: string | null,
): string {
  return [
    'Generate the full content for one job-simulation task,',
    "matching the given candidate's taskType. Produce a scenario and the task components appropriate",
    'to that taskType. Focus on one manageable piece of work that fits the target seniority.',
    '',
    getSeniorityGuidance(seniority),
    '',
    TASK_SCOPE_RULE,
    '',
    READABILITY_RULE,
    '',
    CANDIDATE_FACING_TEXT_RULES,
    '',
    MARKDOWN_RULES,
  ].join('\n');
}

export function buildSpecTaskPromptBase(seniority?: string | null): string {
  return [
    'Generate one job-simulation task. Put every figure the candidate needs into',
    '`data` as raw inputs: the system derives every total, balance, variance, margin and answer from them,',
    'and draws the data table. In scenarioDescription and questionPrompt, state no number at all — the',
    'table shows every figure.',
    'Keep the scenario and question consistent with the supplied data and the case, policy and answer controls derived from it. Do not invent policy terms, transactions or requirements outside those inputs.',
    '',
    getSeniorityGuidance(seniority),
    `Data for this level: ${getSeniorityDataGuidance(seniority)}`,
    '',
    TASK_SCOPE_RULE,
    '',
    READABILITY_RULE,
    '',
    CANDIDATE_FACING_TEXT_RULES,
    '',
    MARKDOWN_RULES,
  ].join('\n');
}

const SPEC_TASK_MODIFICATION_PROMPT_BASE = `You are given an existing task and an employer's requested change.
Return the whole task with the change applied. Keep the data inputs and text the change does not touch.

${CANDIDATE_FACING_TEXT_RULES}

${MARKDOWN_RULES}`;

const TASK_MODIFICATION_PROMPT_BASE = `You are given an existing job-simulation task and a specific
change an employer wants made to it. Modify the task to reflect that request as directly and
minimally as possible — this is an edit, not a rewrite: keep the title, scenario, numbers, options,
and every other detail that the request doesn't touch exactly as they are. Only when the request
requires it for internal consistency (e.g. a changed number that other fields reference) should you
adjust a field you weren't directly asked to change.

${CANDIDATE_FACING_TEXT_RULES}

If the existing text already breaks these rules, fix that as part of the edit.

${MARKDOWN_RULES} Preserve existing markdown structure unless the change calls for different structure.`;

function timingFor(
  pattern: TaskPatternTypeDefinition,
  seniority: string | null | undefined,
  timeBudgetMinutes: number | undefined,
): string {
  return TIMING_AND_LIMITS_RULE(
    seniority,
    timeBudgetMinutes,
    hasReferenceMaterial(patternInterfaceTypes(pattern)),
  );
}

function employerDirection(guidance: string | undefined): string {
  return guidance ? `\nEmployer direction: ${guidance}` : '';
}

export interface GenerateTaskPromptInput {
  pattern: TaskPatternTypeDefinition;
  /** The single interface the task renders in, chosen by the caller for a fixed-interface pattern. */
  interfaceType: InterfaceType;
  seniority?: string | null;
  timeBudgetMinutes?: number;
  guidance?: string;
  revisionNotes?: string[];
}

/** System prompt for the single-call path: one pattern, one interface. */
export function buildGenerateTaskSystemPrompt(
  input: GenerateTaskPromptInput,
): string {
  const {
    pattern,
    interfaceType,
    seniority,
    timeBudgetMinutes,
    guidance,
    revisionNotes,
  } = input;
  const presentation = presentationCapability(interfaceType);
  const guidanceClause = guidance
    ? `\n\nThe employer has requested the following specific direction for this task — ` +
      `prioritize it over default variety unless it conflicts with the rules above: ${guidance}`
    : '';
  const rankingLimit =
    pattern.objectiveComponentType === INTERACTION.PRIORITY_RANKING
      ? `\nKeep each ranking description within ${textLimitsForSeniority(seniority).rankingDescriptionCharacters} characters.`
      : '';
  return (
    `${buildTaskGenerationPromptBase(seniority)}\n\n${timingFor(pattern, seniority, timeBudgetMinutes)}\nState the work once without repeating the scenario or interface instructions.${structuredAnswerRule(pattern.objectiveComponentType)}${rankingLimit}\n\nAvailable controls: ${answerControls(interfaceType, pattern.objectiveComponentType)} ${CONTROL_FIT_RULE}\n\nThis task's interfaceType is "${interfaceType}" — the ` +
    `interfacePayload you generate must match that render mode.` +
    (presentation.guidance ? ` ${presentation.guidance}` : '') +
    `${guidanceClause}${revisionClause(revisionNotes)}`
  );
}

/** System prompt for the flexible path's first call: the work and its evidence, before a presentation is chosen. */
export function buildFlexibleDraftSystemPrompt(
  input: Omit<GenerateTaskPromptInput, 'interfaceType'>,
): string {
  const { pattern, seniority, timeBudgetMinutes, guidance, revisionNotes } =
    input;
  return `${buildTaskGenerationPromptBase(seniority)}\n\n${timingFor(pattern, seniority, timeBudgetMinutes)}\nDescribe the work and its evidence before selecting a presentation. Put supporting artifacts and data in referenceMaterial, and describe the required answer format and reference needs in presentationNeeds. Do not mention controls that have not been selected.${structuredAnswerRule(pattern.objectiveComponentType, 'questionPrompt and presentationNeeds')}${employerDirection(guidance)}${revisionClause(revisionNotes)}`;
}

/** System prompt for the flexible path's second call: pick the one interface that fits the drafted task. */
export function buildFlexibleInterfaceChoicePrompt(
  pattern: TaskPatternTypeDefinition,
  allowedInterfaces: InterfaceType[],
): string {
  const options = allowedInterfaces
    .map((type) => {
      const capability = presentationCapability(type);
      return `${type}: ${answerControls(type, pattern.objectiveComponentType)}${capability.guidance ? ` ${capability.guidance}` : ''}`;
    })
    .join(NEWLINE);
  return `Choose the interface that best supports the task's answer format and reference needs, using presentationNeeds and referenceMaterial.${NEWLINE}${options}`;
}

/** System prompt for the flexible path's third call: fill the chosen interface's payload from the drafted task. */
export function buildFlexiblePayloadPrompt(input: {
  pattern: TaskPatternTypeDefinition;
  interfaceType: InterfaceType;
  seniority?: string | null;
  timeBudgetMinutes?: number;
  revisionNotes?: string[];
}): string {
  const { pattern, interfaceType, seniority, revisionNotes } = input;
  const timeBudgetMinutes = input.timeBudgetMinutes ?? slotBudgetMinutes();
  const capability = presentationCapability(interfaceType);
  const budget = readingBudget(
    timeBudgetMinutes,
    seniority,
    hasReferenceMaterial([interfaceType]),
  );
  const size = `Size: the candidate reads at most ${budget.total} words in all, and this payload's reference tabs, tables and options at most ${budget.reference}. ${wordLimitRule(seniority, timeBudgetMinutes, budget.total)}`;
  return `Fill the payload for the chosen interface "${interfaceType}". ${answerControls(interfaceType, pattern.objectiveComponentType)}${capability.guidance ? ` ${capability.guidance}` : ''}${NEWLINE}${CONTROL_FIT_RULE} ${EVIDENCE_RULE}${NEWLINE}${size} Use a null wordLimit only for an objective-only task. Preserve all facts, evidence, and task requirements.${structuredAnswerRule(pattern.objectiveComponentType)} Put reference material in the payload when it supports it, otherwise add it to the scenario. Set scenarioDescription and questionPrompt to null to keep the draft's, and rewrite one only when the chosen controls or the reference material require it. Do not ask for unavailable controls.${revisionClause(revisionNotes)}`;
}

export interface SpecTaskPromptInput {
  pattern: TaskPatternTypeDefinition;
  seniority?: string | null;
  timeBudgetMinutes?: number;
  guidance?: string;
  revisionNotes?: string[];
  /** True when editing an existing task: the model returns that task with the change applied. */
  isEdit: boolean;
}

/** System prompt for spec-backed tasks: the model writes the text and raw inputs, the template derives the rest. */
export function buildSpecTaskSystemPrompt(input: SpecTaskPromptInput): string {
  const {
    pattern,
    seniority,
    timeBudgetMinutes,
    guidance,
    revisionNotes,
    isEdit,
  } = input;
  const basePrompt = isEdit
    ? [
        SPEC_TASK_MODIFICATION_PROMPT_BASE,
        '',
        getSeniorityGuidance(seniority),
      ].join('\n')
    : buildSpecTaskPromptBase(seniority);
  const guidanceClause = guidance
    ? `\n\nThe employer's direction for this task: ${guidance}`
    : '';
  return `${basePrompt}\n\n${timingFor(pattern, seniority, timeBudgetMinutes)}${isEdit ? '' : `\nState the work once without repeating the scenario or interface instructions.`}\n\nAvailable controls: ${answerControls(pattern.interfaceType, pattern.objectiveComponentType)} ${CONTROL_FIT_RULE}\n\nThis task's interfaceType is "${pattern.interfaceType}".${guidanceClause}${revisionClause(revisionNotes)}`;
}

export interface ModifyTaskPromptInput {
  interfaceType: InterfaceType;
  objectiveType?: ObjectiveComponentType;
  /** The existing task's own interface, which decides whether reference material is shown. */
  referenceInterfaceTypes: InterfaceType[];
  seniority?: string | null;
}

/** System prompt for an edit of an existing task. The task's type and interface stay fixed. */
export function buildModifyTaskSystemPrompt(
  input: ModifyTaskPromptInput,
): string {
  const { interfaceType, objectiveType, referenceInterfaceTypes, seniority } =
    input;
  const presentation = presentationCapability(interfaceType);
  return (
    `${TASK_MODIFICATION_PROMPT_BASE}\n\n${TIMING_AND_LIMITS_RULE(seniority, undefined, hasReferenceMaterial(referenceInterfaceTypes))}\n\nAvailable controls: ${answerControls(interfaceType, objectiveType)} ${CONTROL_FIT_RULE}${structuredAnswerRule(objectiveType)}\n\nThis task's interfaceType is "${interfaceType}" — the interfacePayload you return must still match that render mode.` +
    (presentation.guidance ? ` ${presentation.guidance}` : '')
  );
}
