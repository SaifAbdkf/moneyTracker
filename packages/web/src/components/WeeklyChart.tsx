import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Rules, Transaction } from '@moneytracker/shared';
import { addDays, formatShort } from '../lib/dates.ts';
import {
  OTHER,
  categoryColors,
  formatMoneyRound,
  niceTicks,
  weeklySpending,
} from '../lib/stats.ts';
import { ChartTooltip } from './ChartTooltip.tsx';

/** Last 8 weeks stacked by top categories; clicking a week focuses the date filter on it. */
export function WeeklyChart({
  transactions,
  rules,
  endDate,
  onPickWeek,
}: {
  transactions: Transaction[];
  rules: Rules;
  endDate: string;
  onPickWeek: (weekStart: string) => void;
}) {
  const { rows, series } = weeklySpending(transactions, rules, endDate);
  const colors = categoryColors(rules);
  const ticks = niceTicks(
    Math.max(0, ...rows.map((r) => series.reduce((sum, s) => sum + (r[s] as number), 0))),
  );
  const color = (s: string) => (s === OTHER ? 'var(--other)' : (colors.get(s) ?? 'var(--other)'));
  const weekLabel = (w: string) => `Week of ${formatShort(w)} – ${formatShort(addDays(w, 6))}`;

  return (
    <section className="panel">
      <h2>Weekly spending (8 weeks)</h2>
      {series.length === 0 ? (
        <div className="empty">No spending in these weeks.</div>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart
              data={rows}
              margin={{ left: 0, right: 8, top: 4, bottom: 0 }}
              onClick={(state) => {
                const week = state?.activeLabel;
                if (week) onPickWeek(String(week));
              }}
              style={{ cursor: 'pointer' }}
            >
              <CartesianGrid vertical={false} stroke="var(--gridline)" />
              <XAxis
                dataKey="week"
                tickFormatter={formatShort}
                stroke="var(--baseline)"
                tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                tickLine={false}
              />
              <YAxis
                ticks={ticks}
                domain={[0, ticks.at(-1) ?? 0]}
                tickFormatter={(v: number) => formatMoneyRound(v)}
                tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={60}
              />
              <Tooltip
                cursor={{ fill: 'var(--surface-hover)' }}
                content={(props) => (
                  <ChartTooltip
                    active={props.active}
                    label={props.label}
                    formatLabel={weekLabel}
                    showTotal
                    payload={props.payload?.map((p) => ({
                      name: String(p.name),
                      value: p.value as number,
                      color: color(String(p.name)),
                    }))}
                  />
                )}
              />
              {series.map((s) => (
                <Bar
                  key={s}
                  dataKey={s}
                  stackId="spend"
                  fill={color(s)}
                  stroke="var(--surface-1)"
                  strokeWidth={2}
                  barSize={28}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
          <div className="legend">
            {series.map((s) => (
              <span key={s}>
                <span className="swatch" style={{ background: color(s) }} />
                {s}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
