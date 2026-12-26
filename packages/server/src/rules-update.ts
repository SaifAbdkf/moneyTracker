import { UNCATEGORIZED, recategorize, type Rules, type Transaction } from '@moneytracker/shared';

export type RulesUpdateResult = {
  transactions: Transaction[];
  changed: number; // transactions whose computed category changed
  renamedOverrides: number;
  clearedOverrides: number; // overrides pointing at a deleted category
};

/**
 * Applies a new rule set to stored transactions:
 * 1. renames (old → new) are propagated to manual overrides,
 * 2. overrides pointing at categories that no longer exist are cleared,
 * 3. every transaction is recategorized (remaining overrides untouched).
 */
export function applyRulesUpdate(
  transactions: Transaction[],
  rules: Rules,
  renames: Record<string, string> = {},
): RulesUpdateResult {
  const names = new Set([UNCATEGORIZED, ...rules.categories.map((c) => c.name)]);
  let renamedOverrides = 0;
  let clearedOverrides = 0;

  const withOverrides = transactions.map((t) => {
    if (!t.categoryOverride) return t;
    let override = t.categoryOverride;
    if (renames[override]) {
      override = renames[override]!;
      renamedOverrides++;
    }
    if (!names.has(override)) {
      clearedOverrides++;
      const { categoryOverride: _cleared, ...rest } = t;
      return rest;
    }
    return override === t.categoryOverride ? t : { ...t, categoryOverride: override };
  });

  const updated = recategorize(withOverrides, rules);
  const changed = updated.filter((t, i) => t.category !== transactions[i]!.category).length;
  return { transactions: updated, changed, renamedOverrides, clearedOverrides };
}
