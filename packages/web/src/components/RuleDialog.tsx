import { useEffect, useRef, useState } from 'react';
import {
  UNCATEGORIZED,
  effectiveCategory,
  type Rules,
  type Transaction,
} from '@moneytracker/shared';
import { merchantOf } from '../lib/stats.ts';
import { KeywordPreview } from './KeywordPreview.tsx';

/** "Create rule from this transaction": keyword prefilled from the merchant, live preview. */
export function RuleDialog({
  transaction,
  rules,
  transactions,
  onSave,
  onClose,
}: {
  transaction: Transaction;
  rules: Rules;
  transactions: Transaction[];
  onSave: (category: string, keyword: string) => Promise<void>;
  onClose: () => void;
}) {
  const current = effectiveCategory(transaction);
  const [keyword, setKeyword] = useState(merchantOf(transaction).toLowerCase());
  const [category, setCategory] = useState(
    // Default to a spending category: silently picking Transfer would hide real spending.
    current !== UNCATEGORIZED
      ? current
      : ((rules.categories.find((c) => !c.excludeFromSpending) ?? rules.categories[0])?.name ?? ''),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(category, keyword.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose}>
      <h2>Create rule</h2>
      <p className="muted">
        From: {transaction.description}
        {transaction.descriptionExtra && ` · ${transaction.descriptionExtra}`}
      </p>
      <label className="field">
        <span>Keyword (or /regex/)</span>
        <input
          className="control"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          autoFocus
        />
      </label>
      <label className="field">
        <span>Category</span>
        <select className="control" value={category} onChange={(e) => setCategory(e.target.value)}>
          {rules.categories.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <KeywordPreview
        transactions={transactions}
        rules={rules}
        category={category}
        keyword={keyword}
      />
      {error && <p className="warn-label">{error}</p>}
      <div className="dialog-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={save}
          disabled={saving || !keyword.trim() || !category}
        >
          {saving ? 'Saving…' : 'Add rule'}
        </button>
      </div>
    </dialog>
  );
}
