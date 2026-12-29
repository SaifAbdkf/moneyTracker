import { useState } from 'react';
import type { Budget, Category, Rules, Transaction } from '@moneytracker/shared';
import { addDays, fromIso, monthsBetween, toIso } from '../lib/dates.ts';
import { formatMoney } from '../lib/stats.ts';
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
  monthlyIncome,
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
  monthlyIncome: number; // average cents/month, for the "% of income" hint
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

      {!category.excludeFromSpending && (
        <BudgetEditor
          budget={category.budget}
          monthlyIncome={monthlyIncome}
          onChange={(budget) => onChange({ ...category, budget })}
        />
      )}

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

const monthLabel = (ym: string) =>
  fromIso(`${ym}-01`).toLocaleDateString('en-CA', { month: 'short', year: 'numeric' });

function BudgetEditor({
  budget,
  monthlyIncome,
  onChange,
}: {
  budget: Budget | undefined;
  monthlyIncome: number;
  onChange: (b: Budget | undefined) => void;
}) {
  // Text state so typing "12." isn't reformatted mid-keystroke.
  const [text, setText] = useState(budget ? String(budget.monthlyCents / 100) : '');
  const thisMonth = toIso(new Date()).slice(0, 7);
  // Rollover can start up to two years back (or earlier if already saved that way).
  const twoYearsAgo = addDays(toIso(new Date()), -730);
  const startMonths = monthsBetween(
    budget && budget.since < twoYearsAgo ? budget.since : twoYearsAgo,
    thisMonth,
  ).reverse();

  const setAmount = (value: string) => {
    setText(value);
    const cents = Math.round(Number(value) * 100);
    if (!value.trim() || !Number.isFinite(cents) || cents <= 0) {
      onChange(undefined);
      return;
    }
    onChange({
      monthlyCents: cents,
      rollover: budget?.rollover ?? false,
      since: budget?.since ?? thisMonth,
    });
  };

  return (
    <div className="budget-editor">
      <label className="toggle">
        Monthly budget $
        <input
          className="control budget-input"
          type="number"
          min="0"
          step="any"
          inputMode="decimal"
          placeholder="none"
          value={text}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      {budget && monthlyIncome > 0 && (
        <span
          className="muted budget-share"
          title={`Average monthly income over the last 3 full months with data: ${formatMoney(monthlyIncome)}`}
        >
          {((budget.monthlyCents / monthlyIncome) * 100).toFixed(1)}% of income
        </span>
      )}
      {budget && (
        <>
          <label className="toggle" title="Carry leftover (or overspending) into next month">
            <input
              type="checkbox"
              checked={budget.rollover}
              onChange={(e) => onChange({ ...budget, rollover: e.target.checked })}
            />
            Roll over
          </label>
          {budget.rollover && (
            <label className="toggle">
              since
              <select
                className="control"
                value={budget.since}
                onChange={(e) => onChange({ ...budget, since: e.target.value })}
              >
                {startMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    {monthLabel(ym)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {budget.rollover && budget.since === thisMonth && (
            <span className="muted budget-share">
              Nothing carries until next month. Pick an earlier month to count past months.
            </span>
          )}
        </>
      )}
    </div>
  );
}
