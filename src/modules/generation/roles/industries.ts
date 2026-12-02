import { RoleCategory } from './role-category.enum';

/**
 * The industries (top-level domains) the engine has role modules for. The list is growing: any other
 * industry is looked up from the categories already generated (see role-options.ts), so this static
 * list is only the supported set, not every industry a job can use.
 */
export const SUPPORTED_INDUSTRIES = [
  RoleCategory.FINANCE,
  RoleCategory.SALES,
  RoleCategory.CUSTOMER_SERVICE,
] as const;

/**
 * The fallback industry for work none of the others covers. Its sub-role carries the detail, so the
 * classifier uses it rather than forcing a poor fit.
 */
export const OTHER_INDUSTRY = 'Other';
