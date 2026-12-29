import { useEffect, useMemo, useRef, useState } from 'react';
import { withPaybacks, type Config, type Transaction } from '@moneytracker/shared';
import { formatShort, fromIso } from '../lib/dates.ts';
import { formatMoney } from '../lib/stats.ts';

const MAX_SHOWN = 60;

/** Pick the expense(s) a "pay back" transaction reimburses; nearest dates first. */
export function LinkDialog({
  payback,
  transactions,
  config,
  onSave,
  onClose,
}: {
  payback: Transaction;
  transactions: Transaction[]; // raw (not payback-adjusted)
  config: Config;
  onSave: (linkedTo: string[] | null) => Promise<void>;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<string[]>(payback.linkedTo ?? []);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    const day = (iso: string) => fromIso(iso).getTime() / 864e5;
    return transactions
      .filter((t) => t.amountCents < 0 && t.id !== payback.id)
      .filter(
        (t) =>
          !q ||
          `${t.description} ${t.descriptionExtra ?? ''} ${t.note ?? ''}`.toLowerCase().includes(q),
      )
      .sort(
        (a, b) =>
          Number(selected.includes(b.id)) - Number(selected.includes(a.id)) ||
          Math.abs(day(a.date) - day(payback.date)) - Math.abs(day(b.date) - day(payback.date)),
      )
      .slice(0, MAX_SHOWN);
  }, [transactions, payback, search, selected]);

  // Your share of the selected expenses after every payback, including this one as edited.
  const share = useMemo(() => {
    const draft = transactions.map((t) => (t.id === payback.id ? { ...t, linkedTo: selected } : t));
    return withPaybacks(draft)
      .filter((t) => selected.includes(t.id))
      .reduce((sum, t) => sum - t.amountCents, 0);
  }, [transactions, payback, selected]);

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const save = async () => {
    setSaving(true);
    try {
      await onSave(selected.length ? selected : null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <dialog ref={dialog} className="dialog link-dialog" onClose={onClose}>
      <h2>Link pay back</h2>
      <p className="muted">
        {formatMoney(payback.amountCents)} · {payback.description}
        {payback.descriptionExtra && ` · ${payback.descriptionExtra}`}
      </p>
      <p className="muted">
        Pick the expense(s) this money reimburses. It's subtracted from them (split by amount when
        you pick several), so only your share counts as spending.
      </p>
      <input
        className="control"
        placeholder="Search expenses…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        autoFocus
      />
      <ul className="link-list">
        {candidates.map((t) => (
          <li key={t.id}>
            <label>
              <input
                type="checkbox"
                checked={selected.includes(t.id)}
                onChange={() => toggle(t.id)}
              />
              <span className="date">{formatShort(t.date)}</span>
              <span className="link-desc">
                {t.description}
                {t.descriptionExtra && <span className="desc-extra">{t.descriptionExtra}</span>}
              </span>
              <span className="secondary">{config.accounts[t.accountId]?.name}</span>
              <span className="num">{formatMoney(t.amountCents)}</span>
            </label>
          </li>
        ))}
        {!candidates.length && <li className="empty">No expenses match.</li>}
      </ul>
      {selected.length > 0 && (
        <p className="muted">
          Your share of the {selected.length} selected expense{selected.length > 1 ? 's' : ''} after
          all paybacks: <strong>{formatMoney(share)}</strong>
        </p>
      )}
      {error && <p className="warn-label">{error}</p>}
      <div className="dialog-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : selected.length ? 'Save links' : 'Remove links'}
        </button>
      </div>
    </dialog>
  );
}
