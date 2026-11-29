import { SKILL_LEVEL, SkillLevel } from '../../common/skill-level';

export const TASK_TEXT_LIMITS = {
  rankingLabelCharacters: 60,
} as const;
/**
 * A job saved without a level is treated as mid level. Any other unrecognised value is a data
 * error and fails here, instead of being quietly generated at the wrong difficulty.
 */
export function resolveSkillLevel(skillLevel?: string | null): SkillLevel {
  if (skillLevel === undefined || skillLevel === null) return SKILL_LEVEL.MID;
  const level = Object.values(SKILL_LEVEL).find(
    (known) => known === skillLevel,
  );
  if (!level) {
    throw new Error(
      `Unknown skill level "${skillLevel}". Expected one of: ${Object.values(SKILL_LEVEL).join(', ')}.`,
    );
  }
  return level;
}

const TEXT_LIMITS: Record<
  SkillLevel,
  { questionWords: number; rankingDescriptionCharacters: number }
> = {
  [SKILL_LEVEL.ENTRY]: { questionWords: 80, rankingDescriptionCharacters: 140 },
  [SKILL_LEVEL.JUNIOR]: {
    questionWords: 100,
    rankingDescriptionCharacters: 140,
  },
  [SKILL_LEVEL.MID]: { questionWords: 120, rankingDescriptionCharacters: 160 },
  [SKILL_LEVEL.SENIOR]: {
    questionWords: 140,
    rankingDescriptionCharacters: 180,
  },
};

export function textLimitsForSeniority(skillLevel?: string | null) {
  return TEXT_LIMITS[resolveSkillLevel(skillLevel)];
}
