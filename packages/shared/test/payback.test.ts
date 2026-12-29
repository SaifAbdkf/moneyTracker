import { describe, expect, it } from 'vitest';
import { PAYBACK_CATEGORY, paybackTotals, withPaybacks } from '../src/payback.ts';
import type { Transaction } from '../src/types.ts';

const tx = (id: string, amountCents: number, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: '8315',
  date: '2026-12-26',
  description: id,
  amountCents,
  category: 'travel',
  source: 'json',
  scrapedAt: 'x',
  ...extra,
});

describe('paybacks', () => {
  const airbnb = tx('airbnb', -73496);
  const novasol = tx('novasol', -37607);

  it('splits a payback across linked expenses in proportion, summing exactly', () => {
    const p = tx('p', 10000, { category: PAYBACK_CATEGORY, linkedTo: ['airbnb', 'novasol'] });
    const totals = paybackTotals([airbnb, novasol, p]);
    expect(totals.get('airbnb')! + totals.get('novasol')!).toBe(10000);
    expect(totals.get('airbnb')).toBe(6615); // 734.96 / 1111.03 of $100
  });

  it('adds up several paybacks and keeps the gross amount', () => {
    const p1 = tx('p1', 7000, { categoryOverride: PAYBACK_CATEGORY, linkedTo: ['airbnb'] });
    const p2 = tx('p2', 14000, { categoryOverride: PAYBACK_CATEGORY, linkedTo: ['airbnb'] });
    const [a] = withPaybacks([airbnb, p1, p2]);
    expect(a).toMatchObject({ amountCents: -52496, paidBackCents: 21000, grossCents: -73496 });
  });

  it('ignores links unless the row is a pay back, and never links to income', () => {
    const notPayback = tx('x', 5000, { linkedTo: ['airbnb'] });
    const toIncome = tx('y', 5000, { category: PAYBACK_CATEGORY, linkedTo: ['salary'] });
    expect(paybackTotals([airbnb, tx('salary', 100000), notPayback, toIncome]).size).toBe(0);
  });
});
