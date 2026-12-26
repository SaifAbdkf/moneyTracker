import { describe, expect, it } from 'vitest';
import type { Rules, Transaction } from '@moneytracker/shared';
import { diffRules, nextColor, previewKeyword, PALETTE } from '../src/lib/preview.ts';

const rules: Rules = {
  categories: [
    { name: 'Transfer', color: PALETTE[0]!, excludeFromSpending: true, match: ['payment'] },
    { name: 'Groceries', color: PALETTE[1]!, excludeFromSpending: false, match: ['metro'] },
  ],
};
const tx = (
  id: string,
  description: string,
  category: string,
  extra?: Partial<Transaction>,
): Transaction => ({
  id,
  accountId: '8315',
  date: '2026-12-01',
  description,
  amountCents: -100,
  category,
  source: 'json',
  scrapedAt: 'x',
  ...extra,
});
const txns = [
  tx('a', 'MAXI #1', 'Uncategorized'),
  tx('b', 'MAXI PAYMENT', 'Transfer'), // already caught earlier by Transfer
  tx('c', 'MAXI #2', 'Uncategorized', { categoryOverride: 'Gifts' }), // override: never moves
  tx('d', 'METRO', 'Groceries'),
];

describe('previewKeyword', () => {
  it('counts matches and only the moves this keyword causes', () => {
    const p = previewKeyword(txns, rules, 'Groceries', 'maxi');
    expect(p.matches.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(p.changes.map((c) => [c.t.id, c.to])).toEqual([['a', 'Groceries']]);
  });

  it('reports invalid regex', () => {
    expect(previewKeyword(txns, rules, 'Groceries', '/(/').error).toBe('Invalid regex');
  });
});

describe('diffRules', () => {
  it('lists computed-category changes, skipping overrides', () => {
    const next: Rules = { categories: [rules.categories[1]!] }; // Transfer deleted
    expect(diffRules(txns, next).map((c) => [c.t.id, c.to])).toEqual([['b', 'Uncategorized']]);
  });
});

describe('nextColor', () => {
  it('picks the first unused palette color', () => {
    expect(nextColor(rules)).toBe(PALETTE[2]);
  });
});
