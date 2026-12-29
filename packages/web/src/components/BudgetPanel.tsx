import { budgetStatus, type Rules, type Transaction } from '@moneytracker/shared';
import { fromIso, monthRange, toIso } from '../lib/dates.ts';
import { formatMoneyRound } from '../lib/stats.ts';

/**
 * Spending vs budget for one month, across all accounts. Rollover amounts come from
 * earlier months, so this ignores the account/category filters on purpose.
 */
export function BudgetPanel({
  transactions,
  rules,
  month,
  selected,
  onToggle,
}: {
  transactions: Transaction[];
  rules: Rules;
  month: string; // "YYYY-MM"
  selected: string[];
  onToggle: (category: string) => void;
}) {
  const rows = budgetStatus(transactions, rules, month);
  const label = fromIso(`${month}-01`).toLocaleDateString('en-CA', {
    month: 'long',
    year: 'numeric',
  });

  // How far through the month we are, for the "on pace" tick (current month only).
  const today = toIso(new Date());
  const projected = month > today.slice(0, 7);
  const { from, to } = monthRange(month);
  const pace =
    today >= from! && today <= to! ? Number(today.slice(8)) / Number(to!.slice(8)) : null;

  const total = rows.reduce(
    (sum, r) => ({
      available: sum.available + r.availableCents,
      used: sum.used + r.debtCents + r.spentCents,
    }),
    { available: 0, used: 0 },
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>
          Budgets · {label}
          {projected && <span className="muted"> · projected</span>}
        </h2>
        {rows.length > 0 && (
          <span className="muted num">
            {formatMoneyRound(total.used)} of {formatMoneyRound(total.available)}
          </span>
        )}
      </div>
      {projected && rows.length > 0 && (
        <p className="muted budget-note">
          Carry-over assumes no more spending before {label}; it updates as you spend.
        </p>
      )}
      {rows.length === 0 ? (
        <div className="empty">
          No budgets yet. <a href="#/settings">Set them in Settings</a>.
        </div>
      ) : (
        <div className="budgets">
          {rows.map((r) => {
            // Last month's carried overspend fills the bar first (red), then this month's
            // spending (blue). Over budget, the bar stretches to the total used and a tick
            // marks where the budget ran out, so neither part gets clipped away.
            const spent = Math.max(0, r.spentCents);
            const used = r.debtCents + spent;
            const scale = Math.max(r.availableCents, used, 1);
            const debtWidth = (r.debtCents / scale) * 100;
            const spentWidth = (spent / scale) * 100;
            const over = r.remainingCents < 0;
            return (
              <button
                key={r.category}
                className={`budget ${selected.includes(r.category) ? 'selected' : ''}`}
                onClick={() => onToggle(r.category)}
                title="Click to filter by this category"
              >
                <span className="budget-name">
                  <span className="swatch" style={{ background: r.color }} />
                  {r.category}
                </span>
                <span className="num">
                  {formatMoneyRound(used)}{' '}
                  <span className="muted">/ {formatMoneyRound(r.availableCents)}</span>
                </span>
                <div className="budget-bar">
                  {debtWidth > 0 && (
                    <div className="budget-debt" style={{ width: `${debtWidth}%` }} />
                  )}
                  <div className="budget-spent" style={{ width: `${spentWidth}%` }} />
                  {over && (
                    <span
                      className="limit"
                      style={{ left: `${(r.availableCents / scale) * 100}%` }}
                    />
                  )}
                  {pace !== null && !over && (
                    <span className="pace" style={{ left: `${pace * 100}%` }} />
                  )}
                </div>
                <span className={`budget-left ${over ? 'over' : ''}`}>
                  {over
                    ? `${formatMoneyRound(-r.remainingCents)} over`
                    : `${formatMoneyRound(r.remainingCents)} left`}
                </span>
                {r.debtCents > 0 ? (
                  <span className="budget-carry debt">
                    {formatMoneyRound(r.debtCents)} overspent last month
                  </span>
                ) : (
                  r.creditCents > 0 && (
                    <span className="muted budget-carry">
                      +{formatMoneyRound(r.creditCents)} rolled over
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
