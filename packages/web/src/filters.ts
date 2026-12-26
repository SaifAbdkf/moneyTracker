import { effectiveCategory, type Transaction } from '@moneytracker/shared';
import { inRange, presetRange, type Preset, type Range } from './lib/dates.ts';

export type Filters = {
  preset: Preset;
  custom: Range; // used when preset === 'custom'
  accounts: string[]; // empty = all
  categories: string[]; // empty = all
};

export const DEFAULT_FILTERS: Filters = {
  preset: 'this-week',
  custom: { from: null, to: null },
  accounts: [],
  categories: [],
};

export const rangeOf = (f: Filters): Range =>
  f.preset === 'custom' ? f.custom : presetRange(f.preset);

/** Account + category filters only (charts that pick their own time window use this). */
export function matchesDimensions(t: Transaction, f: Filters): boolean {
  return (
    (f.accounts.length === 0 || f.accounts.includes(t.accountId)) &&
    (f.categories.length === 0 || f.categories.includes(effectiveCategory(t)))
  );
}

export function applyFilters(txns: Transaction[], f: Filters, range = rangeOf(f)): Transaction[] {
  return txns.filter((t) => inRange(t.date, range) && matchesDimensions(t, f));
}
