import { describe, expect, it } from 'vitest';
import type { Rules, Transaction } from '@moneytracker/shared';
import { previousRange, presetRange, weekStart } from '../src/lib/dates.ts';
import {
  averageMonthlyIncome,
  merchantOf,
  niceTicks,
  spendingByCategory,
  summarize,
  weeklySpending,
} from '../src/lib/stats.ts';

const rules: Rules = {
  categories: [
    { name: 'Transfer', color: '#000000', excludeFromSpending: true, match: [] },
    { name: 'Income', color: '#000000', excludeFromSpending: true, match: [] },
    { name: 'Groceries', color: '#000000', excludeFromSpending: false, match: [] },
    { name: 'Dining', color: '#000000', excludeFromSpending: false, match: [] },
  ],
};
let n = 0;
const tx = (
  date: string,
  cents: number,
  category: string,
  extra?: Partial<Transaction>,
): Transaction => ({
  id: String(n++),
  accountId: '8315',
  date,
  description: 'X',
  amountCents: cents,
  category,
  source: 'json',
  scrapedAt: 'x',
  ...extra,
});

describe('dates', () => {
  it('weeks start on Monday', () => {
    expect(weekStart('2026-12-26')).toBe('2026-12-21'); // Saturday → Monday
    expect(weekStart('2026-12-21')).toBe('2026-12-21');
    expect(weekStart('2026-12-27')).toBe('2026-12-21'); // Sunday stays in the same week
  });

  it('computes presets and previous periods', () => {
    expect(presetRange('this-week', '2026-12-26')).toEqual({
      from: '2026-12-21',
      to: '2026-12-26',
    });
    expect(presetRange('last-week', '2026-12-26')).toEqual({
      from: '2026-12-14',
      to: '2026-12-20',
    });
    expect(presetRange('this-month', '2026-12-26')).toEqual({
      from: '2026-12-01',
      to: '2026-12-26',
    });
    expect(previousRange({ from: '2026-12-21', to: '2026-12-27' })).toEqual({
      from: '2026-12-14',
      to: '2026-12-20',
    });
    expect(previousRange({ from: null, to: null })).toBeNull();
  });
});

describe('stats', () => {
  const txns = [
    tx('2026-12-21', -5000, 'Groceries'),
    tx('2026-12-22', 1000, 'Groceries'), // refund
    tx('2026-12-22', -2000, 'Dining', { categoryOverride: 'Groceries' }),
    tx('2026-12-23', -30000, 'Transfer'), // card payment: not spending
    tx('2026-12-24', 250000, 'Income'),
  ];

  it('summarizes spending net of refunds, excluding transfers', () => {
    expect(summarize(txns, rules)).toEqual({ spent: 6000, income: 250000, net: 244000 });
  });

  it('groups by effective category', () => {
    expect(spendingByCategory(txns, rules)).toEqual([{ name: 'Groceries', cents: 6000 }]);
  });

  it('buckets weeks and folds extra categories into Other', () => {
    const { rows, series } = weeklySpending(
      [...txns, tx('2026-12-14', -700, 'Dining')],
      rules,
      '2026-12-26',
      2,
      1,
    );
    expect(series).toEqual(['Groceries', 'Other']);
    expect(rows).toEqual([
      { week: '2026-12-14', Groceries: 0, Other: 700 },
      { week: '2026-12-21', Groceries: 6000, Other: 0 },
    ]);
  });

  it('extracts merchants from card-purchase lines', () => {
    expect(
      merchantOf(
        tx('2026-12-21', -1, 'x', {
          description: 'Achat Interac sans contact - 1234',
          descriptionExtra: 'DOLLARAMA # 6',
        }),
      ),
    ).toBe('DOLLARAMA');
    expect(merchantOf(tx('2026-12-21', -1, 'x', { description: 'METRO PLUS #123 MONTREAL' }))).toBe(
      'METRO PLUS MONTREAL',
    );
  });
});

describe('niceTicks', () => {
  it('uses round dollar steps', () => {
    expect(niceTicks(380000)).toEqual([0, 100000, 200000, 300000, 400000]);
    expect(niceTicks(10620)).toEqual([0, 5000, 10000, 15000]);
    expect(niceTicks(0)).toEqual([0]);
  });
});

describe('averageMonthlyIncome', () => {
  it('averages the last full months, ignoring the current one', () => {
    const txns = [
      tx('2026-08-31', 999999, 'Income'), // outside the window
      tx('2026-09-15', 300000, 'Income'),
      tx('2026-10-15', 300000, 'Income'),
      tx('2026-11-30', 600000, 'Income'),
      tx('2026-11-20', -5000, 'Groceries'),
      tx('2026-12-01', 999999, 'Income'), // current month
    ];
    expect(averageMonthlyIncome(txns, 3, '2026-12-29')).toBe(400000);
  });

  it('only averages months that have data', () => {
    const txns = [tx('2026-11-03', 356091, 'Income'), tx('2026-12-03', 356091, 'Income')];
    expect(averageMonthlyIncome(txns, 3, '2026-12-29')).toBe(356091);
    // Nothing before the current month yet.
    expect(averageMonthlyIncome(txns, 3, '2026-11-20')).toBe(0);
  });
});
