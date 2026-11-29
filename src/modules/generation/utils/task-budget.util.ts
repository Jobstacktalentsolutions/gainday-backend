import { QuestionBankTaskContent } from '../../../db/schema/question-bank.schema';
import { DEFAULT_SIMULATION_TIME_LIMIT_MINUTES } from '../../../db/schema/simulations.schema';
import { generationConfig } from '../../../config/ai.config';
import { InterfaceType } from '../roles/interface-type';
import { countWords } from '../../../utils/word-count.util';
import { SENIORITY, Seniority } from '../../../common/seniority';
import { resolveSeniority, textLimitsForSeniority } from '../task-text-rules';

/**
 * A task's time is a budget. The model chooses the duration and the word limit, and the critic
 * checks them against what this file derives from the slot budget and what the candidate reads.
 */
export const TASK_BUDGET = {
  readingWordsPerMinute: 200,
  /** Share of the reading budget the scenario may use when there is no reference material. */
  scenarioShare: 0.5,
  minWordsRatio: 0.4,
  minMaxWords: 40,
  minMinWords: 20,
  roundingStep: 10,
} as const;

/**
 * What a slot's time is spent on, by level. The level decides how much material the task shows, how long the
 * candidate weighs it, and how fast and how much they write. These are starting values taken from what each
 * level is asked to do (see the difficulty profiles in seniority.prompt.ts) and should be tuned on real results.
 */
interface SeniorityBudget {
  /** Candidate-facing words a slot may hold per minute, so reading leaves time to answer. */
  readingWordsPerBudgetMinute: number;
  /** Words reserved for reference tabs, tables and data when the task has them. */
  referenceWords: number;
  /** Minutes to understand the task and plan the answer. */
  thinkingMinutes: number;
  /** Sustained composing speed for a considered answer, not typing speed. */
  writingWordsPerMinute: number;
  /** The longest written answer worth asking for at this level, however much time is left. */
  maxWrittenWords: number;
}

const BUDGET_BY_SENIORITY: Record<Seniority, SeniorityBudget> = {
  // A short everyday situation with three or four plain rows and a short written reply.
  [SENIORITY.ENTRY]: { readingWordsPerBudgetMinute: 40, referenceWords: 80, thinkingMinutes: 1, writingWordsPerMinute: 25, maxWrittenWords: 100 },
  [SENIORITY.JUNIOR]: { readingWordsPerBudgetMinute: 50, referenceWords: 140, thinkingMinutes: 1, writingWordsPerMinute: 28, maxWrittenWords: 140 },
  [SENIORITY.MID]: { readingWordsPerBudgetMinute: 60, referenceWords: 180, thinkingMinutes: 1, writingWordsPerMinute: 30, maxWrittenWords: 180 },
  // Combines several sources and writes denser, more considered answers.
  [SENIORITY.SENIOR]: { readingWordsPerBudgetMinute: 70, referenceWords: 240, thinkingMinutes: 1, writingWordsPerMinute: 35, maxWrittenWords: 220 },
};

const budgetFor = (seniority?: string | null) =>
  BUDGET_BY_SENIORITY[resolveSeniority(seniority)];

/** Interfaces that show the candidate reference material beside the task. */
const REFERENCE_INTERFACES: ReadonlySet<InterfaceType> = new Set([
  InterfaceType.CASE_FILE_TEXT_AREA,
  InterfaceType.CASE_FILE_RICH_TEXT_COMPOSER,
  InterfaceType.TABLE_VIEW_RESPONSE_PANEL,
  InterfaceType.CSV_DATA_PANEL,
  InterfaceType.TABLE_VIEW_WITH_CHART,
  InterfaceType.STAGED_CHAT,
]);

/** Whether a task built on any of these interfaces gets a reference allowance. */
export function hasReferenceMaterial(
  interfaceTypes: readonly InterfaceType[],
): boolean {
  return interfaceTypes.some((type) => REFERENCE_INTERFACES.has(type));
}

/** Keys of an interface payload that are not material the candidate reads. */
const NON_READING_PAYLOAD_KEYS = new Set([
  'interfaceType',
  'wordLimit',
  'placeholder',
  // The chart is drawn from the table's figures, so reading both would count them twice.
  'chart',
]);

export function slotBudgetMinutes(
  selectedTaskCount: number = generationConfig.selectedTaskCount,
): number {
  return Math.floor(DEFAULT_SIMULATION_TIME_LIMIT_MINUTES / selectedTaskCount);
}

export function readingWordsCeiling(budgetMinutes: number, seniority?: string | null): number {
  return budgetMinutes * budgetFor(seniority).readingWordsPerBudgetMinute;
}

/**
 * How the reading budget splits across the scenario, the question, and reference material. The
 * reference share is reserved only when the task has reference material; the scenario takes what
 * the question and reference do not need, up to its share.
 */
export function readingBudget(
  budgetMinutes: number,
  seniority: string | null | undefined,
  hasReference: boolean,
) {
  const questionWords = textLimitsForSeniority(seniority).questionWords;
  const total = readingWordsCeiling(budgetMinutes, seniority);
  const reference = hasReference ? budgetFor(seniority).referenceWords : 0;
  const shareOfTotal =
    Math.round((total * TASK_BUDGET.scenarioShare) / TASK_BUDGET.roundingStep) *
    TASK_BUDGET.roundingStep;
  const scenario = Math.min(shareOfTotal, total - questionWords - reference);
  return { total, scenario, question: questionWords, reference };
}

/** Words in the scenario and question, and the rest of what the candidate reads as reference material. */
export function readingBreakdown(task: QuestionBankTaskContent) {
  const scenario = countWords(task.scenarioDescription);
  const question = countWords(task.questionPrompt);
  return {
    scenario,
    question,
    reference: Math.max(candidateReadingWords(task) - scenario - question, 0),
  };
}

function stringsIn(value: unknown, skipKeys?: ReadonlySet<string>): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value))
    return value.flatMap((item) => stringsIn(item, skipKeys));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) =>
      skipKeys?.has(key) ? [] : stringsIn(item, skipKeys),
    );
  }
  return [];
}

/** The text the answer control's items are named in: scenario, question, and reference tabs and tables. */
export function candidateContextText(task: QuestionBankTaskContent): string {
  return [
    task.scenarioDescription,
    task.questionPrompt,
    ...stringsIn(task.interfacePayload, NON_READING_PAYLOAD_KEYS),
  ].join('\n');
}

/** The text the candidate must read: the context, plus the answer options. */
export function candidateReadingText(task: QuestionBankTaskContent): string {
  return [
    candidateContextText(task),
    ...stringsIn(task.objectiveComponent),
  ].join('\n');
}

export function candidateReadingWords(task: QuestionBankTaskContent): number {
  return countWords(candidateReadingText(task));
}

function roundToStep(value: number): number {
  return (
    Math.round(value / TASK_BUDGET.roundingStep) * TASK_BUDGET.roundingStep
  );
}

/** Written-answer limit that fits what is left of the budget after reading and planning. */
export function writtenResponseLimit(
  budgetMinutes: number,
  readingWords: number,
  seniority?: string | null,
): { min: number; max: number } {
  const level = budgetFor(seniority);
  const writingMinutes =
    budgetMinutes -
    readingWords / TASK_BUDGET.readingWordsPerMinute -
    level.thinkingMinutes;
  const max = Math.max(
    TASK_BUDGET.minMaxWords,
    Math.min(
      level.maxWrittenWords,
      roundToStep(writingMinutes * level.writingWordsPerMinute),
    ),
  );
  const min = Math.max(
    TASK_BUDGET.minMinWords,
    roundToStep(max * TASK_BUDGET.minWordsRatio),
  );
  return { min, max };
}

/**
 * Sets the written answer's word limit to what fits the time left after reading. The model picks a value
 * from the range its prompt gives; this keeps any value that fits and replaces one that is missing or too
 * long, so the limit is always writable in the budget and never needs a regeneration. A staged chat keeps
 * its own per-reply limit.
 */
export function fitWordLimit(
  task: QuestionBankTaskContent,
  budgetMinutes: number,
  seniority?: string | null,
): QuestionBankTaskContent {
  if (!task.openEndedComponent || task.interfaceType === InterfaceType.STAGED_CHAT) {
    return task;
  }
  const fits = writtenResponseLimit(budgetMinutes, candidateReadingWords(task), seniority);
  const chosen = task.interfacePayload.wordLimit as
    | { min: number; max: number }
    | null
    | undefined;
  if (chosen && chosen.max <= fits.max) return task;
  return {
    ...task,
    interfacePayload: { ...task.interfacePayload, wordLimit: fits },
  };
}
