import { describe, expect, it } from 'vitest';
import {
  UNCATEGORIZED,
  createCategorizer,
  effectiveCategory,
  recategorize,
  validateRules,
  type Rules,
  type Transaction,
} from '../src/index.ts';
import starterRules from '../../../rules.json' with { type: 'json' };

const rules: Rules = {
  categories: [
    {
      name: 'Transfer',
      color: '#64748b',
      excludeFromSpending: true,
      match: ['payment - thank you'],
    },
    { name: 'Groceries', color: '#4ade80', excludeFromSpending: false, match: ['metro', 'maxi'] },
    { name: 'Transport', color: '#a78bfa', excludeFromSpending: false, match: ['/\\bstm\\b/'] },
  ],
};

const tx = (description: string, extra?: Partial<Transaction>): Transaction => ({
  id: 'x',
  accountId: '1234',
  date: '2026-12-21',
  description,
  amountCents: -1000,
  category: UNCATEGORIZED,
  source: 'html',
  scrapedAt: '2026-12-21T00:00:00Z',
  ...extra,
});

describe('createCategorizer', () => {
  const categorize = createCategorizer(rules);

  it('matches substrings case-insensitively', () => {
    expect(categorize(tx('METRO PLUS #123 MONTREAL'))).toBe('Groceries');
    expect(categorize(tx('Maxi & Cie'))).toBe('Groceries');
  });

  it('matches against descriptionExtra too', () => {
    expect(categorize(tx('POS PURCHASE', { descriptionExtra: 'MAXI 8812' }))).toBe('Groceries');
  });

  it('supports /regex/ keywords', () => {
    expect(categorize(tx('STM CARTE OPUS'))).toBe('Transport');
    expect(categorize(tx('INVESTMENT FEE'))).toBe(UNCATEGORIZED);
  });

  it('first matching category wins', () => {
    expect(categorize(tx('PAYMENT - THANK YOU METRO'))).toBe('Transfer');
  });

  it('falls back to Uncategorized', () => {
    expect(categorize(tx('XYZ INC'))).toBe(UNCATEGORIZED);
  });
});

describe('recategorize / effectiveCategory', () => {
  it('updates category but keeps overrides', () => {
    const [t] = recategorize([tx('METRO', { categoryOverride: 'Gifts' })], rules);
    expect(t!.category).toBe('Groceries');
    expect(effectiveCategory(t!)).toBe('Gifts');
  });
});

describe('validateRules', () => {
  it('accepts valid rules', () => {
    expect(validateRules(rules)).toEqual([]);
  });

  it('accepts the starter rules.json', () => {
    expect(validateRules(starterRules as Rules)).toEqual([]);
  });

  it('reports problems', () => {
    const errors = validateRules({
      categories: [
        { name: 'A', color: '#000000', excludeFromSpending: false, match: ['/(/'] },
        { name: 'a', color: 'red', excludeFromSpending: false, match: [''] },
        { name: UNCATEGORIZED, color: '#000000', excludeFromSpending: false, match: [] },
      ],
    });
    expect(errors).toHaveLength(5);
  });
});
