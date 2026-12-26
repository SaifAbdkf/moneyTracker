import {
  createCategorizer,
  keywordMatches,
  type Rules,
  type Transaction,
} from '@moneytracker/shared';

/** Validated categorical palette (dark steps), offered first for new categories. */
export const PALETTE = [
  '#3987e5',
  '#d95926',
  '#199e70',
  '#c98500',
  '#d55181',
  '#008300',
  '#9085e9',
  '#e66767',
];

export function nextColor(rules: Rules): string {
  const used = new Set(rules.categories.map((c) => c.color.toLowerCase()));
  return PALETTE.find((c) => !used.has(c)) ?? PALETTE[0]!;
}

export type Change = { t: Transaction; from: string; to: string };

/**
 * What applying `next` would do to the computed category of each transaction.
 * Overridden transactions are skipped — rules never touch them.
 */
export function diffRules(transactions: Transaction[], next: Rules): Change[] {
  const categorize = createCategorizer(next);
  const changes: Change[] = [];
  for (const t of transactions) {
    if (t.categoryOverride) continue;
    const to = categorize(t);
    if (to !== t.category) changes.push({ t, from: t.category, to });
  }
  return changes;
}

export function withKeyword(rules: Rules, category: string, keyword: string): Rules {
  return {
    categories: rules.categories.map((c) =>
      c.name === category && !c.match.includes(keyword)
        ? { ...c, match: [...c.match, keyword] }
        : c,
    ),
  };
}

/** Live preview for adding `keyword` to `category`: everything it matches, and what would move. */
export function previewKeyword(
  transactions: Transaction[],
  rules: Rules,
  category: string,
  keyword: string,
): { matches: Transaction[]; changes: Change[]; error: string | null } {
  if (!keyword.trim()) return { matches: [], changes: [], error: null };
  try {
    const matches = transactions.filter((t) => keywordMatches(keyword, t));
    const base = diffRules(transactions, rules).map((c) => c.t.id);
    const changes = diffRules(transactions, withKeyword(rules, category, keyword)).filter(
      (c) => !base.includes(c.t.id), // only changes caused by this keyword
    );
    return { matches, changes, error: null };
  } catch {
    return { matches: [], changes: [], error: 'Invalid regex' };
  }
}
