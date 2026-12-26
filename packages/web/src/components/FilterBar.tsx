import { UNCATEGORIZED, type Config, type Rules } from '@moneytracker/shared';
import { PRESETS, presetRange, type Preset } from '../lib/dates.ts';
import { categoryColors } from '../lib/stats.ts';
import type { Filters } from '../filters.ts';
import { MultiSelect } from './MultiSelect.tsx';

export function FilterBar({
  filters,
  onChange,
  rules,
  config,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  rules: Rules;
  config: Config;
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
      {filters.preset === 'custom' && (
        <>
          <input
            type="date"
            className="control"
            value={filters.custom.from ?? ''}
            onChange={(e) =>
              onChange({ ...filters, custom: { ...filters.custom, from: e.target.value || null } })
            }
            aria-label="From"
          />
          <span className="muted">→</span>
          <input
            type="date"
            className="control"
            value={filters.custom.to ?? ''}
            onChange={(e) =>
              onChange({ ...filters, custom: { ...filters.custom, to: e.target.value || null } })
            }
            aria-label="To"
          />
        </>
      )}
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
