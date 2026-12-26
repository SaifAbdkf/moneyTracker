import type { Rules, Transaction } from '@moneytracker/shared';
import { formatMoney, topMerchants } from '../lib/stats.ts';

export function TopMerchants({
  transactions,
  rules,
}: {
  transactions: Transaction[];
  rules: Rules;
}) {
  const merchants = topMerchants(transactions, rules);
  const max = merchants[0]?.cents ?? 0;
  return (
    <section className="panel">
      <h2>Top merchants</h2>
      {merchants.length === 0 ? (
        <div className="empty">No spending in this period.</div>
      ) : (
        <div className="merchants">
          {merchants.map((m) => (
            <div className="merchant" key={m.name} title={`${m.count} transaction(s)`}>
              <span>
                {m.name} <span className="muted">×{m.count}</span>
              </span>
              <span className="num">{formatMoney(m.cents)}</span>
              <div className="merchant-bar">
                <div style={{ width: `${(m.cents / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
