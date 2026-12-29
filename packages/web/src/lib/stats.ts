import {
  UNCATEGORIZED,
  UNCATEGORIZED_COLOR,
  effectiveCategory,
  excludedCategories,
  type Rules,
  type Transaction,
} from '@moneytracker/shared';
import { addDays, monthRange, monthsBetween, toIso, weekStart } from './dates.ts';

/** Category name whose money counts as income in the summary tiles. */
export const INCOME_CATEGORY = 'Income';
export const OTHER = 'Other';

const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const moneyRound = new Intl.NumberFormat('en-CA', {
  style: 'currency',
  currency: 'CAD',
  maximumFractionDigits: 0,
});
export const formatMoney = (cents: number) => money.format(cents / 100);
export const formatMoneyRound = (cents: number) => moneyRound.format(cents / 100);
export const formatCurrency = (cents: number, currency: string) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(cents / 100);

/** Round axis ticks (1/2/2.5/5 × 10^k dollars) covering 0…maxCents. */
export function niceTicks(maxCents: number, count = 4): number[] {
  if (maxCents <= 0) return [0];
  const raw = maxCents / 100 / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)! * 100;
  return Array.from({ length: Math.ceil(maxCents / step) + 1 }, (_, i) => i * step);
}

export function categoryColors(rules: Rules): Map<string, string> {
  const map = new Map(rules.categories.map((c) => [c.name, c.color]));
  map.set(UNCATEGORIZED, UNCATEGORIZED_COLOR);
  return map;
}

export function spendingFilter(rules: Rules) {
  const excluded = excludedCategories(rules);
  return (t: Transaction) => !excluded.has(effectiveCategory(t));
}

/** Spent is positive cents; refunds in a spending category reduce it. */
export function summarize(txns: Transaction[], rules: Rules) {
  const isSpending = spendingFilter(rules);
  let spent = 0;
  let income = 0;
  for (const t of txns) {
    if (isSpending(t)) spent -= t.amountCents;
    else if (effectiveCategory(t) === INCOME_CATEGORY) income += t.amountCents;
  }
  return { spent, income, net: income - spent };
}

/**
 * Average monthly income over the last `months` full months (the current month is excluded).
 * Months before the oldest transaction have no data, so they're left out rather than
 * averaged in as $0. Returns 0 when there's no full month of data yet.
 */
export function averageMonthlyIncome(txns: Transaction[], months = 3, today = toIso(new Date())) {
  if (txns.length === 0) return 0;
  const oldest = txns.reduce((min, t) => (t.date < min ? t.date : min), today).slice(0, 7);
  const d = new Date(`${today.slice(0, 7)}-01T12:00:00`);
  d.setMonth(d.getMonth() - months);
  const window = monthsBetween(toIso(d), today)
    .slice(0, months)
    .filter((ym) => ym >= oldest);
  if (window.length === 0) return 0;
  const from = monthRange(window[0]!).from!;
  const to = monthRange(window.at(-1)!).to!;
  const total = txns
    .filter((t) => t.date >= from && t.date <= to && effectiveCategory(t) === INCOME_CATEGORY)
    .reduce((sum, t) => sum + t.amountCents, 0);
  return Math.round(total / window.length);
}

/** Spending per category, largest first; categories with net refunds are dropped. */
export function spendingByCategory(txns: Transaction[], rules: Rules) {
  const isSpending = spendingFilter(rules);
  const totals = new Map<string, number>();
  for (const t of txns) {
    if (!isSpending(t)) continue;
    const c = effectiveCategory(t);
    totals.set(c, (totals.get(c) ?? 0) - t.amountCents);
  }
  return [...totals]
    .filter(([, cents]) => cents > 0)
    .map(([name, cents]) => ({ name, cents }))
    .sort((a, b) => b.cents - a.cents);
}

export type WeekRow = { week: string; [category: string]: number | string };

/**
 * Weekly spending stacked by category for `weeks` weeks ending with the week of `endDate`.
 * Only the top `topN` categories keep their own series; the rest fold into "Other".
 */
export function weeklySpending(
  txns: Transaction[],
  rules: Rules,
  endDate: string,
  weeks = 8,
  topN = 5,
): { rows: WeekRow[]; series: string[] } {
  const isSpending = spendingFilter(rules);
  const lastWeek = weekStart(endDate);
  const firstWeek = addDays(lastWeek, -7 * (weeks - 1));
  const windowEnd = addDays(lastWeek, 6);
  const inWindow = txns.filter((t) => isSpending(t) && t.date >= firstWeek && t.date <= windowEnd);

  const top = spendingByCategory(inWindow, rules)
    .slice(0, topN)
    .map((c) => c.name);
  const hasOther = inWindow.some((t) => !top.includes(effectiveCategory(t)));
  const series = hasOther ? [...top, OTHER] : top;

  const rows: WeekRow[] = Array.from({ length: weeks }, (_, i) => {
    const row: WeekRow = { week: addDays(firstWeek, 7 * i) };
    for (const s of series) row[s] = 0;
    return row;
  });
  for (const t of inWindow) {
    const i = Math.floor(
      (new Date(`${weekStart(t.date)}T12:00:00`).getTime() -
        new Date(`${firstWeek}T12:00:00`).getTime()) /
        (7 * 864e5),
    );
    const c = effectiveCategory(t);
    const key = top.includes(c) ? c : OTHER;
    rows[i]![key] = (rows[i]![key] as number) - t.amountCents;
  }
  // Net refunds in a week shouldn't draw negative stack segments.
  for (const row of rows) for (const s of series) row[s] = Math.max(0, row[s] as number);
  return { rows, series };
}

/** Best-effort merchant name: chequing card purchases put the merchant on line 2. */
export function merchantOf(t: Transaction): string {
  const generic = /^(achat|purchase|interac|paiement|payment|pos|contactless)/i;
  const raw =
    generic.test(t.description) && t.descriptionExtra ? t.descriptionExtra : t.description;
  return raw
    .replace(/#\s*\d+/g, '')
    .replace(/\s\d{3,}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function topMerchants(txns: Transaction[], rules: Rules, n = 6) {
  const isSpending = spendingFilter(rules);
  const totals = new Map<string, { cents: number; count: number }>();
  for (const t of txns) {
    if (!isSpending(t) || t.amountCents >= 0) continue;
    const m = merchantOf(t);
    const entry = totals.get(m) ?? { cents: 0, count: 0 };
    entry.cents -= t.amountCents;
    entry.count++;
    totals.set(m, entry);
  }
  return [...totals]
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.cents - a.cents)
    .slice(0, n);
}
