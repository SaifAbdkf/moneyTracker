import { useMemo } from 'react';
import { UNCATEGORIZED, type Config, type Rules, type Transaction } from '@moneytracker/shared';
import {
  PRESETS,
  fromIso,
  monthOf,
  monthRange,
  monthsAhead,
  monthsBetween,
  presetRange,
  toIso,
  type Preset,
} from '../lib/dates.ts';
import { categoryColors } from '../lib/stats.ts';
import { rangeOf, type Filters } from '../filters.ts';
import { MultiSelect } from './MultiSelect.tsx';

/** Future months offered in the month picker, to project budget carry-over. */
const PROJECTED_MONTHS = 2;

export function FilterBar({
  filters,
  onChange,
  rules,
  config,
  transactions,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  rules: Rules;
  config: Config;
  transactions: Transaction[];
}) {
  const colors = categoryColors(rules);
  const categoryOptions = [...rules.categories.map((c) => c.name), UNCATEGORIZED].map((name) => ({
    value: name,
    label: name,
    color: colors.get(name),
  }));
  const accountOptions = Object.entries(config.accounts)
    .filter(([, a]) => a.enabled)
    .map(([last4, a]) => ({ value: last4, label: `${a.name} ••${last4}` }));

  // Months from the oldest transaction through PROJECTED_MONTHS past this one (for budget
  // projections), grouped by year, newest first.
  const thisMonth = toIso(new Date()).slice(0, 7);
  const monthsByYear = useMemo(() => {
    const today = toIso(new Date());
    const oldest = transactions.reduce((min, t) => (t.date < min ? t.date : min), today);
    const last = `${monthsAhead(today, PROJECTED_MONTHS)}-01`;
    const byYear = new Map<string, string[]>();
    for (const ym of monthsBetween(oldest, last).reverse()) {
      const year = ym.slice(0, 4);
      byYear.set(year, [...(byYear.get(year) ?? []), ym]);
    }
    return [...byYear];
  }, [transactions]);

  const range = rangeOf(filters);
  const month = monthOf(range);
  // Editing either date switches to a custom range, keeping the other end of what was showing.
  const setDate = (end: 'from' | 'to', value: string) =>
    onChange({ ...filters, preset: 'custom', custom: { ...range, [end]: value || null } });

  const setPreset = (preset: Preset) => {
    // Seed the custom range with whatever was showing, so switching to Custom isn't empty.
    const custom = preset === 'custom' ? presetRange(filters.preset) : filters.custom;
    onChange({ ...filters, preset, custom });
  };

  return (
    <>
      <select
        className="control"
        value={filters.preset}
        onChange={(e) => setPreset(e.target.value as Preset)}
        aria-label="Date range"
      >
        {PRESETS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
      <select
        className="control"
        value={month ?? ''}
        onChange={(e) =>
          e.target.value &&
          onChange({ ...filters, preset: 'custom', custom: monthRange(e.target.value) })
        }
        aria-label="Month"
      >
        <option value="" disabled>
          Month…
        </option>
        {monthsByYear.map(([year, months]) => (
          <optgroup key={year} label={year}>
            {months.map((ym) => (
              <option key={ym} value={ym}>
                {fromIso(`${ym}-01`).toLocaleDateString('en-CA', {
                  month: 'long',
                  year: 'numeric',
                })}
                {ym > thisMonth && ' (projected)'}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <input
        type="date"
        className="control"
        value={range.from ?? ''}
        max={range.to ?? undefined}
        onChange={(e) => setDate('from', e.target.value)}
        aria-label="From"
      />
      <span className="muted">→</span>
      <input
        type="date"
        className="control"
        value={range.to ?? ''}
        min={range.from ?? undefined}
        onChange={(e) => setDate('to', e.target.value)}
        aria-label="To"
      />
      <MultiSelect
        label="Accounts"
        options={accountOptions}
        selected={filters.accounts}
        onChange={(accounts) => onChange({ ...filters, accounts })}
      />
      <MultiSelect
        label="Categories"
        options={categoryOptions}
        selected={filters.categories}
        onChange={(categories) => onChange({ ...filters, categories })}
      />
    </>
  );
}
