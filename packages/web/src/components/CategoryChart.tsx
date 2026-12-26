import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Rules, Transaction } from '@moneytracker/shared';
import { categoryColors, formatMoneyRound, niceTicks, spendingByCategory } from '../lib/stats.ts';
import { ChartTooltip } from './ChartTooltip.tsx';

const ROW_HEIGHT = 30;

/** Horizontal bars, one series → one color; the swatch in each label ties it to its category. */
export function CategoryChart({
  transactions,
  rules,
  selected,
  onToggle,
}: {
  transactions: Transaction[];
  rules: Rules;
  selected: string[];
  onToggle: (category: string) => void;
}) {
  const data = spendingByCategory(transactions, rules);
  const colors = categoryColors(rules);
  const ticks = niceTicks(data[0]?.cents ?? 0);

  const Tick = ({ x, y, payload }: { x?: number; y?: number; payload?: { value: string } }) => {
    const name = payload?.value ?? '';
    const dim = selected.length > 0 && !selected.includes(name);
    return (
      <g
        transform={`translate(${x},${y})`}
        style={{ cursor: 'pointer' }}
        onClick={() => onToggle(name)}
      >
        <rect
          x={-110}
          y={-5}
          width={10}
          height={10}
          rx={3}
          fill={colors.get(name)}
          opacity={dim ? 0.4 : 1}
        />
        <text
          x={-94}
          y={4}
          fill={dim ? 'var(--text-muted)' : 'var(--text-secondary)'}
          fontSize={12}
        >
          {name.length > 13 ? `${name.slice(0, 12)}…` : name}
        </text>
      </g>
    );
  };

  return (
    <section className="panel">
      <h2>Spending by category</h2>
      {data.length === 0 ? (
        <div className="empty">No spending in this period.</div>
      ) : (
        <ResponsiveContainer width="100%" height={data.length * ROW_HEIGHT + 30}>
          <BarChart
            data={data}
            layout="vertical"
            margin={{ left: 0, right: 16, top: 0, bottom: 0 }}
          >
            <CartesianGrid horizontal={false} stroke="var(--gridline)" />
            <XAxis
              type="number"
              dataKey="cents"
              ticks={ticks}
              domain={[0, ticks.at(-1) ?? 0]}
              tickFormatter={(v: number) => formatMoneyRound(v)}
              stroke="var(--baseline)"
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={120}
              tick={<Tick />}
              axisLine={{ stroke: 'var(--baseline)' }}
              tickLine={false}
              interval={0}
            />
            <Tooltip
              cursor={{ fill: 'var(--surface-hover)' }}
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  label={props.label}
                  payload={props.payload?.map((p) => ({
                    name: 'Spent',
                    value: p.value as number,
                    color: colors.get(String(props.label)),
                  }))}
                />
              )}
            />
            <Bar
              dataKey="cents"
              fill="var(--series-1)"
              radius={[0, 4, 4, 0]}
              barSize={16}
              cursor="pointer"
              onClick={(d) => onToggle((d as unknown as { name: string }).name)}
            />
          </BarChart>
        </ResponsiveContainer>
      )}
    </section>
  );
}
