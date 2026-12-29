import { describe, expect, it } from 'vitest';
import { budgetStatus, nextMonth } from '../src/budget.ts';
import { validateRules } from '../src/categorize.ts';
import type { Category, Rules, Transaction } from '../src/types.ts';

const tx = (date: string, amountCents: number, category = 'Food'): Transaction => ({
  id: `${date}${amountCents}${category}`,
  accountId: '8315',
  date,
  description: 'x',
  amountCents,
  category,
  source: 'json',
  scrapedAt: 'x',
});

const cat = (budget?: Category['budget'], extra: Partial<Category> = {}): Category => ({
  name: 'Food',
  color: '#123456',
  excludeFromSpending: false,
  match: [],
  budget,
  ...extra,
});

describe('budgets', () => {
  const txns = [
    tx('2026-10-05', -30000), // Oct: $300 of $400 → +$100
    tx('2026-11-10', -50000), // Nov: $500 of $400 → −$100
    tx('2026-11-12', 2000), // refund in Nov → spent $480 → −$80
    tx('2026-12-01', -10000), // Dec: $100
    tx('2026-12-02', -99999, 'Rent'), // other category ignored
  ];

  const food = (rollover: boolean, since = '2026-10', monthlyCents = 40000): Rules => ({
    categories: [cat({ monthlyCents, rollover, since })],
  });

  it('counts only this month without rollover', () => {
    expect(budgetStatus(txns, food(false), '2026-12')[0]).toMatchObject({
      creditCents: 0,
      debtCents: 0,
      availableCents: 40000,
      spentCents: 10000,
      remainingCents: 30000,
    });
  });

  it('adds leftovers to the next month and keeps rolling them', () => {
    // Oct: +$100 left. Nov: $500 available, $480 spent → +$20 left.
    expect(budgetStatus(txns, food(true), '2026-12')[0]).toMatchObject({
      creditCents: 2000,
      debtCents: 0,
      availableCents: 42000,
      remainingCents: 32000,
    });
    // Months before the start month carry nothing.
    expect(budgetStatus(txns, food(true, '2026-11'), '2026-10')[0]).toMatchObject({
      creditCents: 0,
      debtCents: 0,
    });
  });

  it('carries the whole overspend into next month when it exceeds $20', () => {
    // Starting in Nov: $480 of $400 → $80 over, all of it used up front in Dec.
    expect(budgetStatus(txns, food(true, '2026-11'), '2026-12')[0]).toMatchObject({
      creditCents: 0,
      debtCents: 8000,
      availableCents: 40000,
      spentCents: 10000,
      remainingCents: 22000,
    });
  });

  it('forgives overspending of $20 or less', () => {
    const exactly20 = [tx('2026-11-01', -42000)];
    expect(budgetStatus(exactly20, food(true, '2026-11'), '2026-12')[0]!.debtCents).toBe(0);
    const by2001 = [tx('2026-11-01', -42001)];
    expect(budgetStatus(by2001, food(true, '2026-11'), '2026-12')[0]!.debtCents).toBe(2001);
  });

  it('chains a carry that pushes the next month over again', () => {
    const t = [tx('2026-10-01', -50000), tx('2026-11-01', -35000)];
    // Oct: $100 over → Nov starts with $100 used; +$350 spent = $450 of $400 → $50 over.
    expect(budgetStatus(t, food(true), '2026-12')[0]!.debtCents).toBe(5000);
  });

  it('never carries overspending without rollover', () => {
    const t = [tx('2026-11-01', -90000)];
    expect(budgetStatus(t, food(false, '2026-11'), '2026-12')[0]!.debtCents).toBe(0);
  });

  it('skips categories without a budget or excluded from spending', () => {
    const rules: Rules = {
      categories: [
        cat(),
        cat(
          { monthlyCents: 100, rollover: false, since: '2026-01' },
          { name: 'Income', excludeFromSpending: true },
        ),
      ],
    };
    expect(budgetStatus(txns, rules, '2026-12')).toEqual([]);
  });

  it('rolls over across a year boundary', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2026-09')).toBe('2026-10');
  });

  it('validates budget fields', () => {
    const bad = (budget: Category['budget']) => validateRules({ categories: [cat(budget)] });
    expect(bad({ monthlyCents: 0, rollover: false, since: '2026-01' })).toHaveLength(1);
    expect(bad({ monthlyCents: 100, rollover: false, since: '2026-13' })).toHaveLength(1);
    expect(bad({ monthlyCents: 100, rollover: true, since: '2026-12' })).toEqual([]);
  });
});
