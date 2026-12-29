import { effectiveCategory } from './categorize.ts';
import type { Rules, Transaction } from './types.ts';

/** Overspending up to this much is forgiven; beyond it, the whole overspend carries forward. */
export const OVERSPEND_GRACE_CENTS = 2000;

export type BudgetStatus = {
  category: string;
  color: string;
  monthlyCents: number;
  creditCents: number; // unspent money rolled over from earlier months (≥ 0)
  debtCents: number; // overspending carried in from last month, counted as already used (≥ 0)
  availableCents: number; // monthly + credit
  spentCents: number; // this month's own spending; refunds reduce it
  remainingCents: number; // available − debt − spent; negative = over budget
};

/** "YYYY-MM" of the month after `ym`. */
export function nextMonth(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * Budget standing of every budgeted spending category for `month` ("YYYY-MM").
 * Pass transactions already adjusted for paybacks so only your share counts.
 * With rollover, walking month by month from `since`: leftovers add to the next
 * month's budget, and an overspend above OVERSPEND_GRACE_CENTS carries in full as
 * spending already used next month (so it can chain if that month goes over too).
 */
export function budgetStatus(
  transactions: Transaction[],
  rules: Rules,
  month: string,
): BudgetStatus[] {
  const budgeted = rules.categories.filter((c) => c.budget && !c.excludeFromSpending);
  const names = new Set(budgeted.map((c) => c.name));
  const spent = new Map<string, number>(); // "category|YYYY-MM" → cents
  for (const t of transactions) {
    const c = effectiveCategory(t);
    if (!names.has(c)) continue;
    const key = `${c}|${t.date.slice(0, 7)}`;
    spent.set(key, (spent.get(key) ?? 0) - t.amountCents);
  }
  const spentIn = (c: string, ym: string) => spent.get(`${c}|${ym}`) ?? 0;

  return budgeted.map((c) => {
    const { monthlyCents, rollover, since } = c.budget!;
    let creditCents = 0;
    let debtCents = 0;
    if (rollover) {
      for (let ym = since; ym < month; ym = nextMonth(ym)) {
        const left = monthlyCents + creditCents - debtCents - spentIn(c.name, ym);
        creditCents = Math.max(0, left);
        debtCents = -left > OVERSPEND_GRACE_CENTS ? -left : 0;
      }
    }
    const availableCents = monthlyCents + creditCents;
    const spentCents = spentIn(c.name, month);
    return {
      category: c.name,
      color: c.color,
      monthlyCents,
      creditCents,
      debtCents,
      availableCents,
      spentCents,
      remainingCents: availableCents - debtCents - spentCents,
    };
  });
}
