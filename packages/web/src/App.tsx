import { useEffect, useState } from 'react';
import type { Transaction } from '@moneytracker/shared';
import { api } from './api.ts';
import { FilterBar } from './components/FilterBar.tsx';
import { RuleDialog } from './components/RuleDialog.tsx';
import { SyncButton } from './components/SyncButton.tsx';
import { withKeyword } from './lib/preview.ts';
import { DEFAULT_FILTERS, type Filters } from './filters.ts';
import { Dashboard } from './pages/Dashboard.tsx';
import { Settings } from './pages/Settings.tsx';
import { useData } from './useData.ts';

const FILTERS_KEY = 'moneytracker.filters';

function loadFilters(): Filters {
  try {
    const saved = localStorage.getItem(FILTERS_KEY);
    return saved ? { ...DEFAULT_FILTERS, ...JSON.parse(saved) } : DEFAULT_FILTERS;
  } catch {
    return DEFAULT_FILTERS;
  }
}

function useHashRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onChange = () => setHash(location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash === '#/settings' ? 'settings' : 'dashboard';
}

export function App() {
  const { data, error, reload, replaceTransaction } = useData();
  const [filters, setFilters] = useState<Filters>(loadFilters);
  const [actionError, setActionError] = useState<string | null>(null);
  const [ruleFrom, setRuleFrom] = useState<Transaction | null>(null);
  const route = useHashRoute();

  useEffect(() => {
    try {
      localStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
    } catch {
      // storage unavailable — filters just won't persist
    }
  }, [filters]);

  /** Optimistic single-field update (category override or note); rolls back on failure. */
  const patch = async (
    t: Transaction,
    field: 'categoryOverride' | 'note',
    value: string | null,
    label: string,
  ) => {
    const { [field]: _old, ...rest } = t;
    replaceTransaction(value === null ? rest : { ...rest, [field]: value });
    try {
      replaceTransaction(await api.patchTransaction(t.id, { [field]: value }));
      setActionError(null);
    } catch (err) {
      replaceTransaction(t);
      setActionError(`Couldn't save ${label}: ${err instanceof Error ? err.message : err}`);
    }
  };
  const onOverride = (t: Transaction, category: string | null) =>
    patch(t, 'categoryOverride', category, 'category');
  const onNote = (t: Transaction, note: string | null) => patch(t, 'note', note, 'note');

  const addRule = async (category: string, keyword: string) => {
    if (!data) return;
    await api.saveRules(withKeyword(data.rules, category, keyword));
    await reload();
  };

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand" style={{ color: 'inherit', textDecoration: 'none' }}>
          moneyTracker
        </a>
        {data && route === 'dashboard' && (
          <FilterBar
            filters={filters}
            onChange={setFilters}
            rules={data.rules}
            config={data.config}
          />
        )}
        <span className="spacer" />
        {data && <SyncButton status={data.status} onDone={reload} />}
        <a className="btn ghost" href={route === 'settings' ? '#/' : '#/settings'}>
          {route === 'settings' ? '← Dashboard' : '⚙ Settings'}
        </a>
      </header>

      {(error || actionError) && (
        <div className="error-banner">
          {error
            ? `Can't reach the API (${error}). Is the server running? Try npm run dev.`
            : actionError}
        </div>
      )}

      {data && route === 'dashboard' && (
        <Dashboard
          data={data}
          filters={filters}
          onFilters={setFilters}
          onOverride={onOverride}
          onNote={onNote}
          onCreateRule={setRuleFrom}
        />
      )}
      {data && route === 'settings' && <Settings data={data} onSaved={reload} />}
      {data && ruleFrom && (
        <RuleDialog
          transaction={ruleFrom}
          rules={data.rules}
          transactions={data.transactions}
          onSave={addRule}
          onClose={() => setRuleFrom(null)}
        />
      )}
    </div>
  );
}
