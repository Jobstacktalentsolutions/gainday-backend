import { resolveSeniority } from '../task-text-rules';
import {
  getSeniorityGuidance,
  getSeniorityPlanningGuidance,
} from '../prompts/seniority.prompt';
import { SENIORITY } from '../../../common/seniority';

describe('seniority', () => {
  it('refuses a job with no level instead of defaulting to mid level', () => {
    expect(() => resolveSeniority(undefined)).toThrow('No seniority level is set');
    expect(() => resolveSeniority(null)).toThrow('No seniority level is set');
  });

  it('rejects an unrecognised level instead of guessing', () => {
    expect(() => resolveSeniority('Entry-level')).toThrow('Unknown seniority level');
  });

  it('gives each level its own generation and planning guidance', () => {
    const levels = Object.values(SENIORITY);
    expect(new Set(levels.map((level) => getSeniorityGuidance(level))).size).toBe(levels.length);
    expect(new Set(levels.map((level) => getSeniorityPlanningGuidance(level))).size).toBe(levels.length);
  });
});
