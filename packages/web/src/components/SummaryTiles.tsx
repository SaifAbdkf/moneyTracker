import type { Rules, Transaction } from '@moneytracker/shared';
import { formatMoneyRound, summarize } from '../lib/stats.ts';

function Delta({
  current,
  previous,
  lowerIsGood,
}: {
  current: number;
  previous: number;
  lowerIsGood?: boolean;
}) {
  if (previous === 0) return <div className="tile-delta muted">No prior data</div>;
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100);
  const up = pct > 0;
  const good = lowerIsGood ? !up : up;
  return (
    <div className="tile-delta">
      <span style={{ color: pct === 0 ? undefined : good ? 'var(--good)' : 'var(--critical)' }}>
        {up ? '▲' : pct < 0 ? '▼' : '•'} {Math.abs(pct)}%
      </span>{' '}
      vs previous ({formatMoneyRound(previous)})
    </div>
  );
}

export function SummaryTiles({
  current,
  previous,
  rules,
}: {
  current: Transaction[];
  previous: Transaction[] | null; // null when there's no comparable period (e.g. "All time")
  rules: Rules;
}) {
  const now = summarize(current, rules);
  const before = previous ? summarize(previous, rules) : null;
  const tiles = [
    { label: 'Spent', value: now.spent, prev: before?.spent, lowerIsGood: true },
    { label: 'Income', value: now.income, prev: before?.income },
    { label: 'Net', value: now.net, prev: before?.net },
  ];
  return (
    <div className="tiles">
      {tiles.map((t) => (
        <div className="tile" key={t.label}>
          <div className="tile-label">{t.label}</div>
          <div className="tile-value">{formatMoneyRound(t.value)}</div>
          {t.prev !== undefined && (
            <Delta current={t.value} previous={t.prev} lowerIsGood={t.lowerIsGood} />
          )}
        </div>
      ))}
      <div className="tile">
        <div className="tile-label">Transactions</div>
        <div className="tile-value">{current.length}</div>
      </div>
    </div>
  );
}
