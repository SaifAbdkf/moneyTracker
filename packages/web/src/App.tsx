import { useEffect, useState } from 'react';
import { scrapingEnabled, type Transaction } from '@moneytracker/shared';
import { api } from './api.ts';
import { FilterBar } from './components/FilterBar.tsx';
import { ImportDialog } from './components/ImportDialog.tsx';
import { LinkDialog } from './components/LinkDialog.tsx';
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
  const [linkFrom, setLinkFrom] = useState<Transaction | null>(null);
  const [importing, setImporting] = useState(false);
  const route = useHashRoute();

  useEffect(() => {
    try {
      localStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
    } catch {
      // storage unavailable — filters just won't persist
    }
  }, [filters]);

  /** Optimistic single-field update (override, note or links); rolls back on failure. */
  const patch = async (
    row: Transaction,
    field: 'categoryOverride' | 'note' | 'linkedTo',
    value: string | string[] | null,
    label: string,
  ) => {
    // Rows from the dashboard carry payback-adjusted amounts; always patch the stored one.
    const t = data?.transactions.find((x) => x.id === row.id) ?? row;
    const { [field]: _old, ...rest } = t; // all three fields are optional
    replaceTransaction(value === null ? rest : ({ ...rest, [field]: value } as Transaction));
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
  const onLinks = (t: Transaction, linkedTo: string[] | null) =>
    patch(t, 'linkedTo', linkedTo, 'links');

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
        {data?.status.dataRoot && (
          <span className="sandbox-badge" title={`Data folder: ${data.status.dataRoot}`}>
            {data.status.dataRoot.split('/').at(-1)?.toUpperCase()}
          </span>
        )}
        {data && route === 'dashboard' && (
          <FilterBar
            filters={filters}
            onChange={setFilters}
            rules={data.rules}
            config={data.config}
            transactions={data.transactions}
          />
        )}
        <span className="spacer" />
        {data && (
          <button className="btn ghost" onClick={() => setImporting(true)}>
            ⇪ Import
          </button>
        )}
        {data && scrapingEnabled(data.config) && (
          <SyncButton status={data.status} onDone={reload} />
        )}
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
          onLink={setLinkFrom}
          onSaveBalanceItems={async (items) => {
            await api.saveBalanceItems(items);
            await reload();
          }}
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
      {data && importing && (
        <ImportDialog
          config={data.config}
          onImported={reload}
          onClose={() => setImporting(false)}
        />
      )}
      {data && linkFrom && (
        <LinkDialog
          payback={linkFrom}
          transactions={data.transactions}
          config={data.config}
          onSave={(linkedTo) => onLinks(linkFrom, linkedTo)}
          onClose={() => setLinkFrom(null)}
        />
      )}
    </div>
  );
}
