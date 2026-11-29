import { SENIORITY } from '../../../../common/seniority';
import { writtenResponseLimit, candidateReadingWords, slotBudgetMinutes, readingBudget, hasReferenceMaterial, fitWordLimit } from '../../utils/task-budget.util';
import { taskLengthProblems } from '../../utils/task-length.util';
import { QuestionBankTaskContent } from '../../../../db/schema/question-bank.schema';
import { InterfaceType } from '../../roles/interface-type';

const words = (count: number) => Array(count).fill('word').join(' ');

const task = (overrides: Partial<QuestionBankTaskContent> = {}): QuestionBankTaskContent => ({
  taskType: 'WRITTEN_JUSTIFICATION',
  title: 'Task',
  expectedDurationMinutes: 7,
  scenarioDescription: words(200),
  questionPrompt: words(100),
  openEndedComponent: { prompt: 'x' },
  businessProblemDerived: false,
  interfaceType: InterfaceType.TEXT_AREA,
  interfacePayload: { interfaceType: InterfaceType.TEXT_AREA, placeholder: null, wordLimit: { min: 60, max: 140 } },
  ...overrides,
});

const withLimit = (wordLimit: unknown) =>
  task({ interfacePayload: { interfaceType: InterfaceType.TEXT_AREA, placeholder: null, wordLimit } });

describe('task budget', () => {
  it('splits the simulation time evenly and rounds down', () => {
    expect(slotBudgetMinutes(4)).toBe(7);
  });

  it('shrinks the written limit as reading grows', () => {
    expect(writtenResponseLimit(7, 400, SENIORITY.MID).max).toBeLessThan(writtenResponseLimit(7, 200, SENIORITY.MID).max);
  });

  it('keeps a floor when reading uses the whole budget', () => {
    expect(writtenResponseLimit(7, 2000, SENIORITY.MID)).toEqual({ min: 20, max: 40 });
  });

  it('counts table and tab text but not the placeholder, chart or word limit', () => {
    expect(
      candidateReadingWords(
        task({
          scenarioDescription: words(10),
          questionPrompt: words(10),
          interfacePayload: {
            placeholder: words(50),
            wordLimit: { min: 1, max: 2 },
            chart: { categories: [words(30)] },
            caseFile: { tabs: [{ label: 'Tab', content: words(20) }] },
          },
        }),
      ),
    ).toBe(41);
  });
});

describe('time budget problems', () => {
  it('accepts a duration and word limit that fit the budget', () => {
    expect(taskLengthProblems(task(), undefined, SENIORITY.MID, 7)).toEqual([]);
  });

  it('flags a duration above the budget', () => {
    const problems = taskLengthProblems(task({ expectedDurationMinutes: 12 }), undefined, SENIORITY.MID, 7);
    expect(problems.join(' ')).toContain('12 minutes');
  });

  it('leaves the word limit to the generator, not the critic', () => {
    expect(taskLengthProblems(withLimit({ min: 700, max: 1200 }), undefined, SENIORITY.MID, 7)).toEqual([]);
    expect(taskLengthProblems(withLimit(null), undefined, SENIORITY.MID, 7)).toEqual([]);
  });

  it('tolerates a small reading overshoot but says which section to cut when it is large', () => {
    const slightly = task({ scenarioDescription: words(300), questionPrompt: words(100) });
    expect(taskLengthProblems(slightly, undefined, SENIORITY.MID, 7).join(' ')).not.toContain('must read');
    const heavy = task({ scenarioDescription: words(420), questionPrompt: words(110) });
    const message = taskLengthProblems(heavy, undefined, SENIORITY.MID, 7).join(' ');
    expect(message).toContain('scenario 420 (limit 210)');
    expect(message).toContain('question 110');
  });

  it('reserves a reference allowance only for tasks that show reference material', () => {
    expect(readingBudget(7, SENIORITY.MID, true)).toEqual({ total: 420, scenario: 120, question: 120, reference: 180 });
    expect(readingBudget(7, SENIORITY.MID, false)).toEqual({ total: 420, scenario: 210, question: 120, reference: 0 });
    expect(hasReferenceMaterial([InterfaceType.TEXT_AREA])).toBe(false);
    expect(hasReferenceMaterial([InterfaceType.TEXT_AREA, InterfaceType.CASE_FILE_TEXT_AREA])).toBe(true);
  });
});

describe('budget by level', () => {
  it('gives each level its own reading allowance, reference share and written range', () => {
    const levels = [SENIORITY.ENTRY, SENIORITY.JUNIOR, SENIORITY.MID, SENIORITY.SENIOR];
    const totals = levels.map((level) => readingBudget(7, level, true).total);
    expect(totals).toEqual([...totals].sort((x, y) => x - y));
    expect(new Set(totals).size).toBe(levels.length);
    expect(writtenResponseLimit(7, 0, SENIORITY.ENTRY).max).toBeLessThan(writtenResponseLimit(7, 0, SENIORITY.SENIOR).max);
  });

  it('rejects a missing or unknown level instead of using a default', () => {
    expect(() => readingBudget(7, null, true)).toThrow('No seniority level');
    expect(() => writtenResponseLimit(7, 100, 'Staff')).toThrow('Unknown seniority');
  });
});

describe('fitWordLimit', () => {
  it('keeps a limit that fits', () => {
    const fits = task();
    expect(fitWordLimit(fits, 7, SENIORITY.MID)).toBe(fits);
  });

  it('replaces a limit that is too long, or missing, with one that fits the time left', () => {
    const fitted = fitWordLimit(withLimit({ min: 700, max: 1200 }), 7, SENIORITY.MID);
    const expected = writtenResponseLimit(7, candidateReadingWords(withLimit(null)), SENIORITY.MID);
    expect(fitted.interfacePayload.wordLimit).toEqual(expected);
    expect(fitWordLimit(withLimit(null), 7, SENIORITY.MID).interfacePayload.wordLimit).toEqual(expected);
  });

  it('leaves a task with no written answer alone', () => {
    const objective = task({ openEndedComponent: undefined });
    expect(fitWordLimit(objective, 7, SENIORITY.MID)).toBe(objective);
  });
});
