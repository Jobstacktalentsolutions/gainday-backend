import { canonicalCategory } from '../generation/roles/category-routing';
import {
  capabilityScoreHistory,
  slugifyDomain,
  toCategoryScores,
} from '../submissions/employer-submission.view';
import {
  CategoryKey,
  CategoryKeyScores,
  PassportDomain,
} from './capability-passport.types';
import type { CategoryScores } from '../../db/schema';

export const CATEGORY_KEYS: CategoryKey[] = [
  'problemSolving',
  'judgmentExecution',
  'writtenCommunication',
  'commercialDomainAwareness',
];

export interface AggregatableRow {
  domain: string;
  categoryScores: CategoryScores;
}

/** Composite score after each row, oldest first — rows must already be in that order. Cross-domain:
 *  `points[i]` is the `capabilityPoints` of `rows[i]`. */
export function buildHistory(
  rows: { completedAt: Date }[],
  points: number[],
): {
  history: number[];
  compositeScore: number;
  compositeDelta: number;
} {
  const history = capabilityScoreHistory(
    rows.map((row, index) => ({
      points: points[index],
      completedAt: row.completedAt,
    })),
  );
  const compositeScore = history.at(-1) ?? 0;
  const compositeDelta =
    history.length > 1 ? compositeScore - history[history.length - 2] : 0;
  return { history, compositeScore, compositeDelta };
}

interface ScoreGroup {
  name: string;
  count: number;
  pointsSum: number;
}

/** Splits a stored "Top > Sub-role" category into its top level and sub-role, both trimmed. */
export function splitDomain(domain: string): { top: string; sub: string | null } {
  const [top, ...rest] = canonicalCategory(domain).split('>');
  return { top: top.trim(), sub: rest.join('>').trim() || null };
}

function addToGroup(
  groups: Map<string, ScoreGroup>,
  name: string,
  points: number,
) {
  // Keyed case-insensitively so "Finance" and "finance" are one group; the first spelling is shown.
  const key = name.toLowerCase();
  const group = groups.get(key) ?? { name, count: 0, pointsSum: 0 };
  group.count += 1;
  group.pointsSum += points;
  groups.set(key, group);
}

const scoreOf = ({ count, pointsSum }: ScoreGroup) =>
  Math.round(pointsSum / count / 10);

/**
 * Groups rows by top-level domain (the industry/work type before ">"), averaging capability points
 * down to a 0-100 score. Each domain lists its sub-roles, scored the same way.
 */
export function buildDomainBreakdown<T extends AggregatableRow>(
  rows: T[],
  points: number[],
): PassportDomain[] {
  const topGroups = new Map<string, ScoreGroup>();
  const subGroups = new Map<string, Map<string, ScoreGroup>>();

  rows.forEach((row, index) => {
    const { top, sub } = splitDomain(row.domain);
    addToGroup(topGroups, top, points[index]);
    if (sub) {
      const key = top.toLowerCase();
      const subs = subGroups.get(key) ?? new Map<string, ScoreGroup>();
      addToGroup(subs, sub, points[index]);
      subGroups.set(key, subs);
    }
  });

  return [...topGroups.entries()].map(([key, group]) => ({
    id: slugifyDomain(group.name),
    name: group.name,
    simulationCount: group.count,
    score: scoreOf(group),
    subRoles: [...(subGroups.get(key)?.values() ?? [])]
      .map((sub) => ({
        name: sub.name,
        simulationCount: sub.count,
        score: scoreOf(sub),
      }))
      .sort((a, b) => b.simulationCount - a.simulationCount),
  }));
}

/** Average of each of the 4 raw category scores (0-100) across every row, regardless of domain. */
export function buildDimensions<T extends AggregatableRow>(
  rows: T[],
): CategoryKeyScores {
  const sums = Object.fromEntries(
    CATEGORY_KEYS.map((key) => [key, 0]),
  ) as CategoryKeyScores;
  for (const row of rows) {
    const scores = toCategoryScores(row.categoryScores);
    for (const key of CATEGORY_KEYS) {
      sums[key] += scores[key];
    }
  }
  const averages = {} as CategoryKeyScores;
  for (const key of CATEGORY_KEYS) {
    averages[key] = Math.round(sums[key] / rows.length);
  }
  return averages;
}

export function findWeakestCategory(
  dimensions: CategoryKeyScores,
): CategoryKey {
  return CATEGORY_KEYS.reduce((weakest, key) =>
    dimensions[key] < dimensions[weakest] ? key : weakest,
  );
}

export function findWeakestDomain(domains: PassportDomain[]): string {
  if (domains.length === 0) return 'Unspecified';
  return domains.reduce((weakest, domain) =>
    domain.score < weakest.score ? domain : weakest,
  ).name;
}
