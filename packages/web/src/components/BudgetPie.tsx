import { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { Rules } from '@moneytracker/shared';
import { formatMoneyRound } from '../lib/stats.ts';
import { ChartTooltip } from './ChartTooltip.tsx';

const OPEN_KEY = 'moneytracker.budgetPie';
const UNBUDGETED = 'Unbudgeted';

function loadOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) !== 'closed';
  } catch {
    return true;
  }
}

/**
 * Floating donut of how monthly income is split across budgets, fixed to the right of the
 * viewport so it never shifts the page. Reflects unsaved edits as you type.
 */
export function BudgetPie({ rules, monthlyIncome }: { rules: Rules; monthlyIncome: number }) {
  const [open, setOpen] = useState(loadOpen);
  const toggle = (next: boolean) => {
    setOpen(next);
    try {
      localStorage.setItem(OPEN_KEY, next ? 'open' : 'closed');
    } catch {
      // storage unavailable — the toggle just won't persist
    }
  };

  if (!open) {
    return (
      <button className="btn budget-pie-toggle" onClick={() => toggle(true)}>
        ◔ Budget split
      </button>
    );
  }

  const slices = rules.categories
    .filter((c) => c.budget && !c.excludeFromSpending)
    .map((c) => ({ name: c.name, cents: c.budget!.monthlyCents, color: c.color }))
    .sort((a, b) => b.cents - a.cents);
  const budgeted = slices.reduce((sum, s) => sum + s.cents, 0);
  const left = monthlyIncome - budgeted;
  const data =
    left > 0 ? [...slices, { name: UNBUDGETED, cents: left, color: 'var(--other)' }] : slices;
  // Shares are of income when known; otherwise of the budget total.
  const base = Math.max(monthlyIncome, budgeted);
  const pct = (cents: number) => (base > 0 ? `${((cents / base) * 100).toFixed(1)}%` : '—');

  return (
    <aside className="panel budget-pie">
      <div className="panel-head">
        <h2>Budget split</h2>
        <button className="btn ghost" onClick={() => toggle(false)} aria-label="Hide budget split">
          ✕
        </button>
      </div>
      {slices.length === 0 ? (
        <div className="empty">Set a monthly budget on a category to see the split.</div>
      ) : (
        <>
          <div className="budget-pie-chart">
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie
                  data={data}
                  dataKey="cents"
                  nameKey="name"
                  innerRadius={56}
                  outerRadius={84}
                  paddingAngle={1}
                  stroke="var(--surface-1)"
                  strokeWidth={2}
                  isAnimationActive={false}
                >
                  {data.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Pie>
                <Tooltip
                  content={(props) => (
                    <ChartTooltip
                      active={props.active}
                      payload={props.payload?.map((p) => ({
                        name: String(p.name),
                        value: p.value as number,
                        color: (p.payload as { color: string }).color,
                      }))}
                    />
                  )}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="budget-pie-center">
              <div className="tile-value">
                {monthlyIncome > 0 ? pct(budgeted) : formatMoneyRound(budgeted)}
              </div>
              <div className="muted">{monthlyIncome > 0 ? 'of income' : 'budgeted'}</div>
            </div>
          </div>
          <div className="budget-pie-legend">
            {data.map((d) => (
              <div key={d.name}>
                <span className="budget-name">
                  <span className="swatch" style={{ background: d.color }} />
                  {d.name}
                </span>
                <span className="num">{formatMoneyRound(d.cents)}</span>
                <span className="num muted">{pct(d.cents)}</span>
              </div>
            ))}
          </div>
          <div className="budget-pie-foot muted">
            {monthlyIncome > 0 ? (
              left >= 0 ? (
                <>
                  {formatMoneyRound(budgeted)} of {formatMoneyRound(monthlyIncome)} avg. income
                </>
              ) : (
                <span className="warn-label">
                  Budgets exceed income by {formatMoneyRound(-left)}
                </span>
              )
            ) : (
              'No full month of income yet to compare against'
            )}
          </div>
        </>
      )}
    </aside>
  );
}
