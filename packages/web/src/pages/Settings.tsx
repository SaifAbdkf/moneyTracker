import { useEffect, useMemo, useState } from 'react';
import {
  effectiveCategory,
  scrapingEnabled,
  validateRules,
  type Config,
  type Rules,
} from '@moneytracker/shared';
import { api } from '../api.ts';
import { BudgetPie } from '../components/BudgetPie.tsx';
import { CategoryEditor, type DraftCategory } from '../components/CategoryEditor.tsx';
import { diffRules, nextColor } from '../lib/preview.ts';
import { averageMonthlyIncome } from '../lib/stats.ts';
import type { Data } from '../useData.ts';

const toDraft = (rules: Rules): DraftCategory[] =>
  rules.categories.map((c) => ({ ...c, key: crypto.randomUUID(), originalName: c.name }));

const toRules = (draft: DraftCategory[]): Rules => ({
  categories: draft.map(({ key: _key, originalName: _orig, budget, ...c }) => ({
    ...c,
    name: c.name.trim(),
    // Budgets only make sense for spending; dropping undefined keeps the dirty check exact.
    ...(budget && !c.excludeFromSpending ? { budget } : {}),
  })),
});

export function Settings({ data, onSaved }: { data: Data; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState(() => toDraft(data.rules));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  const draftRules = useMemo(() => toRules(draft), [draft]);
  const dirty = JSON.stringify(draftRules) !== JSON.stringify(data.rules);
  const errors = useMemo(() => validateRules(draftRules), [draftRules]);
  const impact = useMemo(
    () => (dirty && !errors.length ? diffRules(data.transactions, draftRules).length : 0),
    [dirty, errors, data.transactions, draftRules],
  );

  // Warn before leaving with unsaved changes (reload/close, or hash navigation).
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onHash = () => {
      if (location.hash !== '#/settings' && !confirm('Discard unsaved rule changes?')) {
        location.hash = '#/settings';
      }
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('hashchange', onHash);
    };
  }, [dirty]);

  const monthlyIncome = useMemo(() => averageMonthlyIncome(data.transactions), [data.transactions]);

  const update = (i: number, c: DraftCategory) =>
    setDraft((d) => d.map((x, j) => (j === i ? c : x)));

  const move = (from: number, to: number) =>
    setDraft((d) => {
      if (to < 0 || to >= d.length || from === to) return d;
      const next = [...d];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });

  const remove = (i: number) => {
    const c = draft[i]!;
    const name = c.originalName;
    const inIt = name ? data.transactions.filter((t) => effectiveCategory(t) === name).length : 0;
    const overrides = name
      ? data.transactions.filter((t) => t.categoryOverride === name).length
      : 0;
    const details = [
      inIt && `${inIt} transaction(s) are in it and will be re-categorized by the remaining rules`,
      overrides && `${overrides} manual override(s) will be cleared`,
    ].filter(Boolean);
    if (!confirm(`Delete "${c.name}"?${details.length ? `\n\n${details.join('\n')}` : ''}`)) return;
    setDraft((d) => d.filter((_, j) => j !== i));
  };

  const add = () =>
    setDraft((d) => [
      ...d,
      {
        key: crypto.randomUUID(),
        originalName: null,
        name: `New category ${d.length + 1}`,
        color: nextColor(toRules(d)),
        excludeFromSpending: false,
        match: [],
      },
    ]);

  const save = async () => {
    const renames = Object.fromEntries(
      draft
        .filter((c) => c.originalName && c.originalName !== c.name.trim())
        .map((c) => [c.originalName!, c.name.trim()]),
    );
    setSaving(true);
    try {
      const res = await api.saveRules(draftRules, renames);
      await onSaved();
      setDraft((d) => d.map((c) => ({ ...c, name: c.name.trim(), originalName: c.name.trim() })));
      const parts = [`${res.changed} transaction(s) re-categorized`];
      if (res.renamedOverrides) parts.push(`${res.renamedOverrides} override(s) renamed`);
      if (res.clearedOverrides) parts.push(`${res.clearedOverrides} override(s) cleared`);
      setMessage({ kind: 'ok', text: `Saved · ${parts.join(' · ')}` });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="settings">
      <section>
        <div className="settings-head">
          <div>
            <h1>Categories & rules</h1>
            <p className="muted">
              Rules are checked top to bottom; the first category with a matching keyword wins.
              Keywords match anywhere in the description, ignoring case. Wrap in <code>/…/</code>{' '}
              for a regex.
            </p>
          </div>
          <button className="btn" onClick={add}>
            + Add category
          </button>
        </div>

        <div className="cat-list">
          {draft.map((c, i) => (
            <CategoryEditor
              key={c.key}
              category={c}
              index={i}
              count={draft.length}
              rules={draftRules}
              transactions={data.transactions}
              monthlyIncome={monthlyIncome}
              onChange={(next) => update(i, next)}
              onMove={move}
              onDelete={() => remove(i)}
              dragProps={{
                onDragStart: () => setDragFrom(i),
                onDragEnd: () => setDragFrom(null),
                onDragOver: (e) => e.preventDefault(),
                onDrop: () => {
                  if (dragFrom !== null) move(dragFrom, i);
                  setDragFrom(null);
                },
                className: dragFrom === i ? 'dragging' : undefined,
              }}
            />
          ))}
        </div>
      </section>

      <DataSources config={data.config} onSaved={onSaved} />
      <AccountsEditor config={data.config} onSaved={onSaved} />

      <BudgetPie rules={draftRules} monthlyIncome={monthlyIncome} />

      {(dirty || message) && (
        <div className={`save-bar ${message?.kind === 'error' ? 'error' : ''}`}>
          {dirty ? (
            <>
              <span>
                {errors.length ? (
                  <span className="warn-label">⚠ {errors[0]}</span>
                ) : (
                  <>Unsaved changes · saving will re-categorize {impact} transaction(s)</>
                )}
              </span>
              <span className="spacer" />
              <button
                className="btn ghost"
                onClick={() => {
                  setDraft(toDraft(data.rules));
                  setMessage(null);
                }}
              >
                Discard
              </button>
              <button className="btn primary" onClick={save} disabled={saving || errors.length > 0}>
                {saving ? 'Saving…' : 'Save rules'}
              </button>
            </>
          ) : (
            <>
              <span>{message?.text}</span>
              <span className="spacer" />
              <button className="btn ghost" onClick={() => setMessage(null)} aria-label="Dismiss">
                ✕
              </button>
            </>
          )}
        </div>
      )}
    </main>
  );
}

function AccountsEditor({ config, onSaved }: { config: Config; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState(config);
  const [status, setStatus] = useState<string | null>(null);
  const dirty = JSON.stringify(draft.accounts) !== JSON.stringify(config.accounts);

  const set = (last4: string, patch: Partial<Config['accounts'][string]>) =>
    setDraft((d) => ({
      accounts: { ...d.accounts, [last4]: { ...d.accounts[last4]!, ...patch } },
    }));

  const save = async () => {
    try {
      // Only accounts are edited here; keep other settings as last saved.
      await api.saveConfig({ ...config, accounts: draft.accounts });
      await onSaved();
      setStatus('Saved');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section>
      <div className="settings-head">
        <div>
          <h1>Accounts</h1>
          <p className="muted">
            Only enabled accounts are synced and shown in filters. Disabling keeps existing data.
          </p>
        </div>
      </div>
      <div className="panel accounts">
        {Object.entries(draft.accounts).map(([last4, a]) => (
          <div className="account-row" key={last4}>
            <input
              className="control"
              value={a.name}
              onChange={(e) => set(last4, { name: e.target.value })}
              aria-label={`Name for account ${last4}`}
            />
            <span className="muted">
              ••{last4} · {a.type} ·{' '}
              {a.source === 'manual' ? 'imported from files' : a.rbcAccountId}
            </span>
            <span className="spacer" />
            <label className="toggle">
              <input
                type="checkbox"
                checked={a.enabled}
                onChange={(e) => set(last4, { enabled: e.target.checked })}
              />
              {a.source === 'manual' ? 'Show' : 'Sync'}
            </label>
          </div>
        ))}
        <div className="account-row">
          <span className="muted">{status}</span>
          <span className="spacer" />
          <button className="btn primary" onClick={save} disabled={!dirty}>
            Save accounts
          </button>
        </div>
      </div>
    </section>
  );
}

function DataSources({ config, onSaved }: { config: Config; onSaved: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const enabled = scrapingEnabled(config);

  const toggle = async (scraping: boolean) => {
    try {
      await api.saveConfig({ ...config, scrapingEnabled: scraping });
      await onSaved();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section>
      <div className="settings-head">
        <div>
          <h1>Data sources</h1>
          <p className="muted">
            Statements can always be imported with <strong>⇪ Import</strong>. Scraping signs in to
            RBC with the login in <code>.env</code> and pulls new transactions on{' '}
            <strong>Sync now</strong>.
          </p>
        </div>
      </div>
      <div className="panel accounts">
        <div className="account-row">
          <label className="toggle">
            <input type="checkbox" checked={enabled} onChange={(e) => toggle(e.target.checked)} />
            Scrape RBC (Sync now)
          </label>
          <span className="muted">
            {enabled ? 'On' : 'Off — statements only; Sync now is hidden'}
          </span>
          {error && <span className="warn-label">{error}</span>}
        </div>
      </div>
    </section>
  );
}
