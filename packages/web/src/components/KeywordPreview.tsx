import type { Rules, Transaction } from '@moneytracker/shared';
import { formatShort } from '../lib/dates.ts';
import { previewKeyword } from '../lib/preview.ts';
import { formatMoney } from '../lib/stats.ts';

const SAMPLE = 6;

/** "Matches N transactions · M would move here", plus a short sample. */
export function KeywordPreview({
  transactions,
  rules,
  category,
  keyword,
}: {
  transactions: Transaction[];
  rules: Rules;
  category: string;
  keyword: string;
}) {
  if (!keyword.trim()) return null;
  const { matches, changes, error } = previewKeyword(transactions, rules, category, keyword);
  if (error) return <div className="preview warn-label">{error}</div>;

  const moving = new Set(changes.map((c) => c.t.id));
  const shadowed = matches.filter(
    (t) => !moving.has(t.id) && !t.categoryOverride && t.category !== category,
  ).length;

  return (
    <div className="preview">
      <div>
        Matches <strong>{matches.length}</strong> transaction{matches.length === 1 ? '' : 's'}
        {changes.length > 0 && (
          <>
            {' '}
            · <strong>{changes.length}</strong> would move to {category}
          </>
        )}
        {shadowed > 0 && (
          <span className="muted"> · {shadowed} already caught by an earlier category</span>
        )}
      </div>
      {matches.slice(0, SAMPLE).map((t) => (
        <div className="preview-row" key={t.id}>
          <span className="date">{formatShort(t.date)}</span>
          <span className="preview-desc">
            {t.description}{' '}
            {t.descriptionExtra && <span className="muted">{t.descriptionExtra}</span>}
          </span>
          <span className="num">{formatMoney(t.amountCents)}</span>
        </div>
      ))}
      {matches.length > SAMPLE && <div className="muted">…and {matches.length - SAMPLE} more</div>}
    </div>
  );
}
