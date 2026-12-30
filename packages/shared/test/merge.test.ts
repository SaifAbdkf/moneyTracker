import { describe, expect, it } from 'vitest';
import type { RawTransaction, Transaction } from '@moneytracker/shared';
import { mergeTransactions } from '../src/merge.ts';

const raw = (id: string, date: string, extra?: Partial<RawTransaction>) => ({
  id,
  accountId: '8315',
  date,
  description: 'METRO',
  amountCents: -1000,
  source: 'json' as const,
  ...extra,
});

describe('mergeTransactions', () => {
  const categorize = () => 'Groceries';

  it('adds only unknown ids, keeps existing overrides, sorts newest first', () => {
    const existing: Transaction[] = [
      {
        ...raw('a', '2026-12-01'),
        category: 'Groceries',
        categoryOverride: 'Gifts',
        note: 'for mom',
        scrapedAt: 'old',
      },
    ];
    const { merged, added } = mergeTransactions(
      existing,
      [raw('a', '2026-12-01'), raw('b', '2026-12-05', { rbcId: 'x' }), raw('b', '2026-12-05')],
      categorize,
      'now',
    );
    expect(added.map((t) => t.id)).toEqual(['b']);
    expect(added[0]).not.toHaveProperty('rbcId');
    expect(added[0]).toMatchObject({ category: 'Groceries', scrapedAt: 'now' });
    expect(merged.map((t) => t.id)).toEqual(['b', 'a']);
    expect(merged[1]).toMatchObject({ categoryOverride: 'Gifts', note: 'for mom' });
  });

  it('re-running with the same rows adds nothing', () => {
    const first = mergeTransactions([], [raw('a', '2026-12-01')], categorize, 'now');
    expect(
      mergeTransactions(first.merged, [raw('a', '2026-12-01')], categorize, 'later').added,
    ).toEqual([]);
  });
});
