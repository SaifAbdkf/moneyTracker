import { formatMoney } from '../lib/stats.ts';

type Entry = { name?: string | number; value?: number | string; color?: string };

/** Shared tooltip: text in ink tokens, a swatch carries the series identity. */
export function ChartTooltip({
  active,
  payload,
  label,
  formatLabel,
  showTotal,
}: {
  active?: boolean;
  payload?: Entry[];
  label?: string | number;
  formatLabel?: (label: string) => string;
  showTotal?: boolean;
}) {
  if (!active || !payload?.length) return null;
  const entries = payload.filter((e) => Number(e.value) > 0).reverse();
  const total = entries.reduce((s, e) => s + Number(e.value), 0);
  return (
    <div className="tooltip">
      {label !== undefined && (
        <div className="tooltip-title">{formatLabel ? formatLabel(String(label)) : label}</div>
      )}
      {entries.map((e) => (
        <div className="tooltip-row" key={String(e.name)}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="swatch" style={{ background: e.color }} />
            {e.name}
          </span>
          <span>{formatMoney(Number(e.value))}</span>
        </div>
      ))}
      {showTotal && entries.length > 1 && (
        <div className="tooltip-row" style={{ marginTop: 4, color: 'var(--text-secondary)' }}>
          <span>Total</span>
          <span>{formatMoney(total)}</span>
        </div>
      )}
    </div>
  );
}
