import type { Category, Rules, Transaction } from './types.ts';

export const UNCATEGORIZED = 'Uncategorized';
// Light neutral, kept clearly apart from the dark "Other" bucket in stacked charts.
export const UNCATEGORIZED_COLOR = '#b5b3a9';

type Matcher = (text: string) => boolean;

const REGEX_KEYWORD = /^\/(.+)\/$/;

function compileKeyword(keyword: string): Matcher {
  const regex = REGEX_KEYWORD.exec(keyword);
  if (regex) {
    const re = new RegExp(regex[1]!, 'i');
    return (text) => re.test(text);
  }
  const needle = keyword.toLowerCase();
  return (text) => text.includes(needle);
}

export function matchText(t: { description: string; descriptionExtra?: string }): string {
  return `${t.description} ${t.descriptionExtra ?? ''}`.toLowerCase();
}

export function keywordMatches(
  keyword: string,
  t: { description: string; descriptionExtra?: string },
) {
  return compileKeyword(keyword)(matchText(t));
}

/** Compiles rules once; returns a function mapping a transaction to its category name. */
export function createCategorizer(rules: Rules) {
  const compiled = rules.categories.map((c) => ({
    name: c.name,
    matchers: c.match.map(compileKeyword),
  }));
  return (t: { description: string; descriptionExtra?: string }): string => {
    const text = matchText(t);
    for (const c of compiled) {
      if (c.matchers.some((m) => m(text))) return c.name;
    }
    return UNCATEGORIZED;
  };
}

export function effectiveCategory(t: Pick<Transaction, 'category' | 'categoryOverride'>): string {
  return t.categoryOverride ?? t.category;
}

/** Re-applies rules to every transaction; manual overrides are left as-is. */
export function recategorize(transactions: Transaction[], rules: Rules): Transaction[] {
  const categorize = createCategorizer(rules);
  return transactions.map((t) => ({ ...t, category: categorize(t) }));
}

/** Names of categories whose amounts should not count as spending (e.g. Transfer, Income). */
export function excludedCategories(rules: Rules): Set<string> {
  return new Set(rules.categories.filter((c) => c.excludeFromSpending).map((c) => c.name));
}

/** Returns a list of human-readable problems; empty means valid. */
export function validateRules(rules: Rules): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  rules.categories.forEach((c: Category, i) => {
    const label = c.name?.trim() ? `"${c.name}"` : `#${i + 1}`;
    if (!c.name?.trim()) errors.push(`Category ${label} has no name`);
    else if (c.name === UNCATEGORIZED) errors.push(`"${UNCATEGORIZED}" is reserved`);
    else if (seen.has(c.name.toLowerCase())) errors.push(`Duplicate category name ${label}`);
    seen.add(c.name?.toLowerCase());
    if (!/^#[0-9a-f]{6}$/i.test(c.color))
      errors.push(`Category ${label} has invalid color "${c.color}"`);
    for (const k of c.match) {
      if (!k.trim()) errors.push(`Category ${label} has an empty keyword`);
      const regex = REGEX_KEYWORD.exec(k);
      if (regex) {
        try {
          new RegExp(regex[1]!, 'i');
        } catch {
          errors.push(`Category ${label} has invalid regex ${k}`);
        }
      }
    }
    if (c.budget) {
      if (!Number.isInteger(c.budget.monthlyCents) || c.budget.monthlyCents <= 0)
        errors.push(`Category ${label} needs a budget above $0`);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c.budget.since))
        errors.push(`Category ${label} has an invalid budget start month "${c.budget.since}"`);
    }
  });
  return errors;
}
