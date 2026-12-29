import { useMemo, useState } from 'react';
import {
  UNCATEGORIZED,
  effectiveCategory,
  isPayback,
  type Config,
  type Rules,
  type Transaction,
} from '@moneytracker/shared';
import { formatShort } from '../lib/dates.ts';
import { categoryColors, formatCurrency, formatMoney } from '../lib/stats.ts';
import { NoteEditor } from './NoteEditor.tsx';

type SortKey = 'date' | 'description' | 'account' | 'category' | 'amount';

/** Dashboard rows: expenses may be reduced by linked paybacks (see withPaybacks). */
type Row = Transaction & { paidBackCents?: number; grossCents?: number };

/** What actually moved through the account, before paybacks. */
const grossOf = (t: Row) => t.grossCents ?? t.amountCents;

export function TransactionsTable({
  transactions,
  rules,
  config,
  onOverride,
  onNote,
  onCreateRule,
  onLink,
  all,
}: {
  transactions: Row[];
  all: Row[]; // unfiltered, to describe linked expenses outside the current filters
  rules: Rules;
  config: Config;
  onOverride: (t: Transaction, category: string | null) => void;
  onNote: (t: Transaction, note: string | null) => void;
  onCreateRule: (t: Transaction) => void;
  onLink: (t: Transaction) => void;
}) {
  const [search, setSearch] = useState('');
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 });

  const colors = categoryColors(rules);
  const categoryNames = [...rules.categories.map((c) => c.name), UNCATEGORIZED];
  const accountName = (id: string) => config.accounts[id]?.name ?? `••${id}`;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? transactions.filter((t) =>
          `${t.description} ${t.descriptionExtra ?? ''} ${t.note ?? ''}`.toLowerCase().includes(q),
        )
      : transactions;
    const value = (t: Row): string | number => {
      switch (sort.key) {
        case 'date':
          return t.date;
        case 'description':
          return t.description.toLowerCase();
        case 'account':
          return accountName(t.accountId);
        case 'category':
          return effectiveCategory(t);
        case 'amount':
          return t.amountCents; // your share, as displayed
      }
    };
    return [...filtered].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [transactions, search, sort, config]);

  const total = rows.reduce((sum, t) => sum + grossOf(t), 0);
  const describe = (id: string) => {
    const t = all.find((x) => x.id === id);
    return t
      ? `${formatShort(t.date)} ${t.descriptionExtra ?? t.description}`
      : 'a deleted expense';
  };

  const header = (key: SortKey, label: string, className?: string) => (
    <th
      className={className}
      onClick={() =>
        setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : key === 'date' ? -1 : 1 }))
      }
      aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
    >
      {label} {sort.key === key ? (sort.dir === 1 ? '↑' : '↓') : ''}
    </th>
  );

  return (
    <section className="panel table-panel">
      <div className="table-tools">
        <input
          className="control"
          placeholder="Search descriptions and notes…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {header('date', 'Date')}
              {header('description', 'Description')}
              {header('account', 'Account')}
              {header('category', 'Category')}
              {header('amount', 'Amount', 'num')}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const category = effectiveCategory(t);
              const uncategorized = category === UNCATEGORIZED;
              return (
                <tr key={t.id} className={uncategorized ? 'uncategorized' : undefined}>
                  <td className="date">{formatShort(t.date)}</td>
                  <td>
                    <span className="desc-main">
                      {t.description}
                      {!t.note && editingNote !== t.id && (
                        <button
                          className="btn ghost note-btn"
                          onClick={() => setEditingNote(t.id)}
                          title="Add a note explaining this transaction"
                        >
                          + note
                        </button>
                      )}
                    </span>
                    {t.descriptionExtra && <span className="desc-extra">{t.descriptionExtra}</span>}
                    <NoteEditor
                      note={t.note}
                      editing={editingNote === t.id}
                      onEdit={() => setEditingNote(t.id)}
                      onDone={() => setEditingNote(null)}
                      onSave={(note) => onNote(t, note)}
                    />
                  </td>
                  <td className="secondary">{accountName(t.accountId)}</td>
                  <td className="cat-td">
                    <div className="cat-cell">
                      <span className="swatch" style={{ background: colors.get(category) }} />
                      <select
                        className="cat-select"
                        value={category}
                        onChange={(e) =>
                          // Picking the rule-computed category clears the override.
                          onOverride(t, e.target.value === t.category ? null : e.target.value)
                        }
                        aria-label={`Category for ${t.description}`}
                      >
                        {categoryNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                      {t.categoryOverride && (
                        <span className="override-mark" title={`Rules say: ${t.category}`}>
                          ✎
                        </span>
                      )}
                      {isPayback(t) && (
                        <button
                          className="btn ghost link-btn"
                          onClick={() => onLink(t)}
                          title={
                            t.linkedTo?.length
                              ? `Pays back: ${t.linkedTo.map(describe).join(', ')}`
                              : 'Link to the expense(s) this money reimburses'
                          }
                        >
                          {t.linkedTo?.length ? `🔗 ${t.linkedTo.length} linked` : '🔗 link'}
                        </button>
                      )}
                      {uncategorized && <span className="warn-label">⚠</span>}
                      {uncategorized && (
                        <button
                          className="btn ghost row-action"
                          onClick={() => onCreateRule(t)}
                          title="Create a rule from this transaction"
                        >
                          + rule
                        </button>
                      )}
                    </div>
                  </td>
                  <td className={`num ${t.amountCents > 0 ? 'amount-in' : ''}`}>
                    <span title={t.paidBackCents ? 'Your share after paybacks' : undefined}>
                      {formatMoney(t.amountCents)}
                    </span>
                    {t.paidBackCents !== undefined && (
                      <div className="amount-paidback">
                        <s>{formatMoney(grossOf(t))}</s>
                        <span className="back">↩ {formatMoney(t.paidBackCents)} back</span>
                      </div>
                    )}
                    {t.original && (
                      <div
                        className="amount-original"
                        title={`1 ${t.original.currency} = ${t.original.rate} CAD`}
                      >
                        {formatCurrency(t.original.amountCents, t.original.currency)}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <div className="empty">No transactions match these filters.</div>}
      </div>
      <div className="table-footer">
        <span>{rows.length} transactions</span>
        <span>Net {formatMoney(total)}</span>
      </div>
    </section>
  );
}
