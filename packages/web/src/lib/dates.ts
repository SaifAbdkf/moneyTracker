// All dates are local "YYYY-MM-DD" strings, matching Transaction.date.

export type Preset = 'this-week' | 'last-week' | 'this-month' | 'last-2-months' | 'all' | 'custom';

export const PRESETS: { value: Preset; label: string }[] = [
  { value: 'this-week', label: 'This week' },
  { value: 'last-week', label: 'Last week' },
  { value: 'this-month', label: 'This month' },
  { value: 'last-2-months', label: 'Last 2 months' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom…' },
];

export type Range = { from: string | null; to: string | null };

export const toIso = (d: Date) => d.toLocaleDateString('en-CA');
export const fromIso = (s: string) => new Date(`${s}T12:00:00`);

export function addDays(iso: string, days: number): string {
  const d = fromIso(iso);
  d.setDate(d.getDate() + days);
  return toIso(d);
}

/** Monday of the week containing `iso` (weeks run Monday → Sunday). */
export function weekStart(iso: string): string {
  const d = fromIso(iso);
  return addDays(iso, -((d.getDay() + 6) % 7));
}

export function presetRange(preset: Preset, today = toIso(new Date())): Range {
  switch (preset) {
    case 'this-week':
      return { from: weekStart(today), to: today };
    case 'last-week': {
      const start = addDays(weekStart(today), -7);
      return { from: start, to: addDays(start, 6) };
    }
    case 'this-month':
      return { from: `${today.slice(0, 8)}01`, to: today };
    case 'last-2-months': {
      const d = fromIso(today);
      d.setMonth(d.getMonth() - 2);
      return { from: toIso(d), to: today };
    }
    default:
      return { from: null, to: null };
  }
}

/** The same-length period immediately before `range`, for "vs previous" deltas. */
export function previousRange(range: Range): Range | null {
  if (!range.from || !range.to) return null;
  const days = Math.round((fromIso(range.to).getTime() - fromIso(range.from).getTime()) / 864e5);
  const to = addDays(range.from, -1);
  return { from: addDays(to, -days), to };
}

/** First → last day of a "YYYY-MM" month. */
export function monthRange(ym: string): Range {
  const d = fromIso(`${ym}-01`);
  return { from: `${ym}-01`, to: toIso(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
}

/** The "YYYY-MM" month `range` covers exactly, or null if it isn't a whole month. */
export function monthOf(range: Range): string | null {
  if (!range.from || !range.to) return null;
  const ym = range.from.slice(0, 7);
  const r = monthRange(ym);
  return r.from === range.from && r.to === range.to ? ym : null;
}

/** "YYYY-MM" of the month `n` months after the one containing `iso`. */
export function monthsAhead(iso: string, n: number): string {
  const d = fromIso(`${iso.slice(0, 7)}-01`);
  d.setMonth(d.getMonth() + n);
  return toIso(d).slice(0, 7);
}

/** Every "YYYY-MM" from `from`'s month through `to`'s, oldest first. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = fromIso(`${from.slice(0, 7)}-01`);
  const end = to.slice(0, 7);
  for (let ym = from.slice(0, 7); ym <= end; ym = toIso(d).slice(0, 7)) {
    out.push(ym);
    d.setMonth(d.getMonth() + 1);
  }
  return out;
}

export const inRange = (date: string, r: Range) =>
  (!r.from || date >= r.from) && (!r.to || date <= r.to);

export function formatShort(iso: string): string {
  return fromIso(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

export function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
