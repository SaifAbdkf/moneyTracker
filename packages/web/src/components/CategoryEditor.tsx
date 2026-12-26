import { useState } from 'react';
import type { Category, Rules, Transaction } from '@moneytracker/shared';
import { KeywordPreview } from './KeywordPreview.tsx';

export type DraftCategory = Category & {
  key: string; // stable client id, survives renames
  originalName: string | null; // name when loaded; null for new categories
};

export function CategoryEditor({
  category,
  index,
  count,
  rules,
  transactions,
  onChange,
  onMove,
  onDelete,
  dragProps,
}: {
  category: DraftCategory;
  index: number;
  count: number;
  rules: Rules;
  transactions: Transaction[];
  onChange: (c: DraftCategory) => void;
  onMove: (from: number, to: number) => void;
  onDelete: () => void;
  dragProps: React.HTMLAttributes<HTMLDivElement>;
}) {
  const [keyword, setKeyword] = useState('');
  // Draggable only while the handle is held, so text in the inputs stays selectable.
  const [armed, setArmed] = useState(false);

  const addKeyword = () => {
    const k = keyword.trim();
    if (!k || category.match.includes(k)) return;
    onChange({ ...category, match: [...category.match, k] });
    setKeyword('');
  };

  return (
    <div
      {...dragProps}
      className={`cat-editor panel ${dragProps.className ?? ''}`}
      draggable={armed}
      onDragEnd={(e) => {
        setArmed(false);
        dragProps.onDragEnd?.(e);
      }}
    >
      <div className="cat-editor-head">
        <span
          className="drag-handle"
          title="Drag to reorder (first match wins)"
          onMouseDown={() => setArmed(true)}
          onMouseUp={() => setArmed(false)}
        >
          ⠿
        </span>
        <span className="muted priority">#{index + 1}</span>
        <input
          type="color"
          className="color-input"
          value={category.color}
          onChange={(e) => onChange({ ...category, color: e.target.value })}
          aria-label={`Color for ${category.name}`}
        />
        <input
          className="control name-input"
          value={category.name}
          onChange={(e) => onChange({ ...category, name: e.target.value })}
          aria-label="Category name"
        />
        {category.originalName && category.originalName !== category.name && (
          <span className="muted">renamed from {category.originalName}</span>
        )}
        <label className="toggle" title="Transfers, income, etc. don't count as spending">
          <input
            type="checkbox"
            checked={category.excludeFromSpending}
            onChange={(e) => onChange({ ...category, excludeFromSpending: e.target.checked })}
          />
          Exclude from spending
        </label>
        <span className="spacer" />
        <button
          className="btn ghost"
          onClick={() => onMove(index, index - 1)}
          disabled={index === 0}
          aria-label="Move up"
        >
          ↑
        </button>
        <button
          className="btn ghost"
          onClick={() => onMove(index, index + 1)}
          disabled={index === count - 1}
          aria-label="Move down"
        >
          ↓
        </button>
        <button className="btn ghost danger" onClick={onDelete} aria-label="Delete category">
          Delete
        </button>
      </div>

      <div className="chips">
        {category.match.map((k) => (
          <span className={`chip ${/^\/.+\/$/.test(k) ? 'regex' : ''}`} key={k}>
            {k}
            <button
              onClick={() =>
                onChange({ ...category, match: category.match.filter((x) => x !== k) })
              }
              aria-label={`Remove ${k}`}
            >
              ×
            </button>
          </span>
        ))}
        <input
          className="control chip-input"
          placeholder="Add keyword or /regex/…"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addKeyword()}
        />
        {keyword.trim() && (
          <button className="btn" onClick={addKeyword}>
            Add
          </button>
        )}
      </div>
      <KeywordPreview
        transactions={transactions}
        rules={rules}
        category={category.name}
        keyword={keyword}
      />
    </div>
  );
}
