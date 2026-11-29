import { SENIORITY, Seniority } from '../../common/seniority';

export const TASK_TEXT_LIMITS = {
  rankingLabelCharacters: 60,
  /** Widest table a candidate reads on screen, for a table payload and for a CSV data panel. */
  maxTableColumns: 6,
} as const;
/**
 * The employer always chooses the level, so a missing or unrecognised value is a data error and fails
 * here, instead of being quietly generated at a default difficulty.
 */
export function resolveSeniority(seniority?: string | null): Seniority {
  if (!seniority) {
    throw new Error('No seniority level is set; the employer must choose one.');
  }
  const level = Object.values(SENIORITY).find(
    (known) => known === seniority,
  );
  if (!level) {
    throw new Error(
      `Unknown seniority level "${seniority}". Expected one of: ${Object.values(SENIORITY).join(', ')}.`,
    );
  }
  return level;
}

const TEXT_LIMITS: Record<
  Seniority,
  { questionWords: number; rankingDescriptionCharacters: number }
> = {
  [SENIORITY.ENTRY]: { questionWords: 80, rankingDescriptionCharacters: 140 },
  [SENIORITY.JUNIOR]: {
    questionWords: 100,
    rankingDescriptionCharacters: 140,
  },
  [SENIORITY.MID]: { questionWords: 120, rankingDescriptionCharacters: 160 },
  [SENIORITY.SENIOR]: {
    questionWords: 140,
    rankingDescriptionCharacters: 180,
  },
};

export function textLimitsForSeniority(seniority?: string | null) {
  return TEXT_LIMITS[resolveSeniority(seniority)];
}
