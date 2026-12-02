import { SUPPORTED_INDUSTRIES } from './industries';

// Role values saved before the form used category labels. They still resolve to the same role. This is
// a data migration, not a routing rule: it only renames values the product itself used to save.
const LEGACY_ROLE_NAMES: Record<string, string> = {
  FINANCE: 'Finance',
  SALES: 'Sales',
  CUSTOMER_SERVICE: 'Customer Service',
};

const collapseSpaces = (value: string) => value.replace(/\s+/g, ' ').trim();

/**
 * The industry a top-level name refers to: a legacy value, or the same name from the closed list in
 * any casing. An unknown name keeps its (collapsed) spelling so existing data still loads until it
 * is cleaned up.
 */
function canonicalIndustry(name: string): string {
  const collapsed = collapseSpaces(name);
  const legacy = LEGACY_ROLE_NAMES[collapsed.toUpperCase()];
  if (legacy) return legacy;
  const known = SUPPORTED_INDUSTRIES.find(
    (industry) => industry.toLowerCase() === collapsed.toLowerCase(),
  );
  return known ?? collapsed;
}

/** A category as the product stores it: "Industry > Sub-role", spacing collapsed, industry matched to the closed list. Nothing is inferred here. */
export function canonicalCategory(role: string): string {
  const [top, ...rest] = role.split('>');
  const industry = canonicalIndustry(top);
  const subRole = collapseSpaces(rest.join('>'));
  return subRole ? `${industry} > ${subRole}` : industry;
}

/** Splits a category into its industry and sub-role; `subRole` is null when there is none. */
export function splitCategory(category: string): {
  industry: string;
  subRole: string | null;
} {
  const [top, ...rest] = canonicalCategory(category).split('>');
  return { industry: top.trim(), subRole: rest.join('>').trim() || null };
}

/** The stored category text for an industry and an optional sub-role. */
export function formatCategory(industry: string, subRole?: string | null): string {
  return canonicalCategory(subRole ? `${industry} > ${subRole}` : industry);
}

/**
 * Whether the classifier must still pick the sub-role. An employer role that already names a
 * sub-role is used as saved, so the classifier call is skipped.
 */
export function needsRoleInference(declaredRole: string | undefined): boolean {
  return !declaredRole || splitCategory(declaredRole).subRole === null;
}

/**
 * The key that scopes novelty checks: the role and sub-role, with spacing and case normalised so
 * "Finance>Reconciliation" and "finance > reconciliation" are the same pool.
 */
export function roleScopeKey(category: string): string {
  return canonicalCategory(category)
    .split('>')
    .map((part) => part.trim().toLowerCase())
    .join(' > ');
}

/**
 * The category for a job. The employer's chosen role is the top level and is never overridden: a
 * sub-role the employer named is used as is, and otherwise the inferred sub-role is kept only when it
 * sits under the same top level. Without a chosen role, the inferred category is used.
 */
export function resolveCategory(declaredRole: string | undefined, inferred: string): string {
  const inferredCategory = canonicalCategory(inferred);
  if (declaredRole === undefined || declaredRole.trim() === '') return inferredCategory;

  const declared = canonicalCategory(declaredRole);
  if (declared.includes('>')) return declared;

  const inferredTop = inferredCategory.split('>')[0].trim().toLowerCase();
  return inferredTop === declared.toLowerCase() ? inferredCategory : declared;
}
