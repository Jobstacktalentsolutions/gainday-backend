import {
  canonicalCategory,
  formatCategory,
  needsRoleInference,
  resolveCategory,
  splitCategory,
} from './category-routing';

describe('canonicalCategory', () => {
  it.each([
    ['Sales > SDR', 'Sales > SDR'],
    ['Sales ', 'Sales'],
    ['  finance  >  Corporate   FP&A ', 'Finance > Corporate FP&A'],
    ['CUSTOMER_SERVICE > Support', 'Customer Service > Support'],
    ['FINANCE', 'Finance'],
    ['Unknown Industry > Thing', 'Unknown Industry > Thing'],
  ])('canonicalises %j to %j', (input, expected) => {
    expect(canonicalCategory(input)).toBe(expected);
  });

  it('keeps the sub-role text intact, including further ">" separators', () => {
    expect(canonicalCategory('Sales > Enterprise > EMEA')).toBe('Sales > Enterprise > EMEA');
  });
});

describe('splitCategory and formatCategory', () => {
  it('splits a stored category into industry and sub-role', () => {
    expect(splitCategory('Sales > SDR')).toEqual({ industry: 'Sales', subRole: 'SDR' });
    expect(splitCategory('Sales')).toEqual({ industry: 'Sales', subRole: null });
  });

  it('formats an industry with or without a sub-role', () => {
    expect(formatCategory('Finance', 'Private Equity')).toBe('Finance > Private Equity');
    expect(formatCategory('Finance', '')).toBe('Finance');
    expect(formatCategory('Finance', null)).toBe('Finance');
  });
});

describe('needsRoleInference', () => {
  it('skips the classifier when the employer role already names a sub-role', () => {
    expect(needsRoleInference('Sales > SDR')).toBe(false);
  });

  it('runs the classifier when there is no role or only an industry', () => {
    expect(needsRoleInference(undefined)).toBe(true);
    expect(needsRoleInference('Sales')).toBe(true);
  });
});

describe('resolveCategory', () => {
  it('keeps the employer industry and takes the inferred sub-role when they match', () => {
    expect(resolveCategory('Sales', 'Sales > Enterprise')).toBe('Sales > Enterprise');
  });

  it('uses the employer role when the inferred industry differs', () => {
    expect(resolveCategory('Sales', 'Finance > Reporting')).toBe('Sales');
  });
});
