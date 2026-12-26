import { describe, expect, it } from 'vitest';
import type { Rules, Transaction } from '@moneytracker/shared';
import { applyRulesUpdate } from '../src/rules-update.ts';

const tx = (id: string, description: string, extra?: Partial<Transaction>): Transaction => ({
  id,
  accountId: '8315',
  date: '2026-12-01',
  description,
  amountCents: -1000,
  category: 'Uncategorized',
  source: 'json',
  scrapedAt: 'x',
  ...extra,
});

const rules = (...names: [string, string[]][]): Rules => ({
  categories: names.map(([name, match]) => ({
    name,
    color: '#000000',
    excludeFromSpending: false,
    match,
  })),
});

describe('applyRulesUpdate', () => {
  it('recategorizes and counts changes', () => {
    const r = applyRulesUpdate([tx('a', 'METRO'), tx('b', 'XYZ')], rules(['Groceries', ['metro']]));
    expect(r.transactions.map((t) => t.category)).toEqual(['Groceries', 'Uncategorized']);
    expect(r.changed).toBe(1);
  });

  it('propagates renames to overrides', () => {
    const r = applyRulesUpdate(
      [tx('a', 'COSTCO', { categoryOverride: 'Gifts' })],
      rules(['Presents', []]),
      { Gifts: 'Presents' },
    );
    expect(r.transactions[0]!.categoryOverride).toBe('Presents');
    expect(r.renamedOverrides).toBe(1);
  });

  it('clears overrides pointing at deleted categories', () => {
    const r = applyRulesUpdate([tx('a', 'COSTCO', { categoryOverride: 'Gifts' })], rules());
    expect(r.transactions[0]).not.toHaveProperty('categoryOverride');
    expect(r.clearedOverrides).toBe(1);
  });

  it('keeps overrides to Uncategorized', () => {
    const r = applyRulesUpdate(
      [tx('a', 'METRO', { categoryOverride: 'Uncategorized' })],
      rules(['Groceries', ['metro']]),
    );
    expect(r.transactions[0]!.categoryOverride).toBe('Uncategorized');
  });
});
