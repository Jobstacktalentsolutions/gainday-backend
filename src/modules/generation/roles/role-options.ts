import { DrizzleDb } from '../../../db/client';
import { jobExtractions } from '../../../db/schema';
import { splitCategory } from './category-routing';
import { OTHER_INDUSTRY, SUPPORTED_INDUSTRIES } from './industries';

/** How many existing sub-roles to offer per industry, most used first. */
export const SUB_ROLE_OPTIONS_PER_INDUSTRY = 20;

export interface RoleOptions {
  /** Supported industries first, then industries already generated (most used first), then "Other". */
  industries: string[];
  /** Sub-roles already used under each industry, most used first. */
  subRolesByIndustry: Record<string, string[]>;
}

const byCountDesc = (counts: Map<string, number>) =>
  [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);

/**
 * The industries and the sub-roles already used under each. The employer form offers these as
 * choices, and the classifier is given them so it reuses an existing industry or sub-role name.
 * Industries come from the generated categories, so new ones appear without a code change.
 */
export async function loadRoleOptions(db: DrizzleDb): Promise<RoleOptions> {
  const rows = await db
    .select({ category: jobExtractions.category })
    .from(jobExtractions);

  const industryCounts = new Map<string, number>();
  const subCounts = new Map<string, Map<string, number>>();
  for (const { category } of rows) {
    const { industry, subRole } = splitCategory(category);
    industryCounts.set(industry, (industryCounts.get(industry) ?? 0) + 1);
    if (!subRole) continue;
    const subs = subCounts.get(industry) ?? new Map<string, number>();
    subs.set(subRole, (subs.get(subRole) ?? 0) + 1);
    subCounts.set(industry, subs);
  }

  const observed = byCountDesc(industryCounts).filter(
    (industry) => !(SUPPORTED_INDUSTRIES as readonly string[]).includes(industry) && industry !== OTHER_INDUSTRY,
  );
  const industries = [...SUPPORTED_INDUSTRIES, ...observed, OTHER_INDUSTRY];

  const subRolesByIndustry: Record<string, string[]> = {};
  for (const [industry, subs] of subCounts) {
    subRolesByIndustry[industry] = byCountDesc(subs).slice(0, SUB_ROLE_OPTIONS_PER_INDUSTRY);
  }

  return { industries, subRolesByIndustry };
}
