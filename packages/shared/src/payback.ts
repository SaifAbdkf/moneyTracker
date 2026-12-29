import { effectiveCategory } from './categorize.ts';
import type { Transaction } from './types.ts';

/** Money friends send back for something you paid; subtracted from the expenses it's linked to. */
export const PAYBACK_CATEGORY = 'pay back';

export const isPayback = (t: Pick<Transaction, 'category' | 'categoryOverride'>) =>
  effectiveCategory(t) === PAYBACK_CATEGORY;

/**
 * How much of each expense was paid back (positive cents, keyed by expense id).
 * A payback linked to several expenses is split in proportion to their amounts; the
 * largest-remainder rounding keeps the parts summing to the exact payback.
 */
export function paybackTotals(transactions: Transaction[]): Map<string, number> {
  const byId = new Map(transactions.map((t) => [t.id, t]));
  const totals = new Map<string, number>();
  for (const p of transactions) {
    if (!p.linkedTo?.length || !isPayback(p) || p.amountCents <= 0) continue;
    const expenses = p.linkedTo
      .map((id) => byId.get(id))
      .filter((e): e is Transaction => !!e && e.amountCents < 0);
    const weight = expenses.reduce((sum, e) => sum - e.amountCents, 0);
    if (!weight) continue;

    const parts = expenses.map((e) => {
      const exact = (p.amountCents * -e.amountCents) / weight;
      return { id: e.id, cents: Math.floor(exact), remainder: exact - Math.floor(exact) };
    });
    let left = p.amountCents - parts.reduce((sum, x) => sum + x.cents, 0);
    for (const x of [...parts].sort((a, b) => b.remainder - a.remainder)) {
      if (left-- <= 0) break;
      x.cents++;
    }
    for (const x of parts) totals.set(x.id, (totals.get(x.id) ?? 0) + x.cents);
  }
  return totals;
}

/** Your share of each transaction: expenses reduced by what friends paid back. */
export function withPaybacks<T extends Transaction>(
  transactions: T[],
): (T & { paidBackCents?: number; grossCents?: number })[] {
  const totals = paybackTotals(transactions);
  return transactions.map((t) => {
    const paidBack = totals.get(t.id);
    return paidBack
      ? {
          ...t,
          amountCents: t.amountCents + paidBack,
          paidBackCents: paidBack,
          grossCents: t.amountCents,
        }
      : t;
  });
}
