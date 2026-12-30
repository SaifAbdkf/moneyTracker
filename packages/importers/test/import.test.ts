import { describe, expect, it } from 'vitest';
import type { Transaction } from '@moneytracker/shared';
import { dropDuplicates } from '../src/import.ts';

const row = (id: string, date: string, amountCents: number, accountId = '8315') => ({
  id,
  accountId,
  date,
  description: 'X',
  amountCents,
  source: 'pdf' as const,
});
const stored = (id: string, date: string, amountCents: number, accountId = '8315') =>
  ({
    ...row(id, date, amountCents, accountId),
    category: 'c',
    scrapedAt: 'x',
    source: 'json',
  }) as Transaction;

describe('statement dedupe', () => {
  it('skips rows already stored under the same id', () => {
    const r = dropDuplicates(
      [row('a', '2026-10-01', -100)],
      [stored('a', '2026-10-01', -100)],
      true,
    );
    expect(r).toMatchObject({ fresh: [], alreadyImported: 1, duplicates: 0 });
  });

  it('matches scraped rows by account, date and amount, one for one', () => {
    const existing = [stored('rbc:1', '2026-10-01', -229), stored('rbc:2', '2026-10-02', -500)];
    const incoming = [
      row('p1', '2026-10-01', -229), // scraped already
      row('p2', '2026-10-01', -229), // a second identical coffee: new
      row('p3', '2026-10-02', -500, '8943'), // other account: new
    ];
    const r = dropDuplicates(incoming, existing, false);
    expect(r.fresh.map((x) => x.id)).toEqual(['p2', 'p3']);
    expect(r.duplicates).toBe(1);
  });

  it('never fuzzy-matches formats with stable ids', () => {
    const r = dropDuplicates(
      [row('wise:2', '2026-10-01', -100)],
      [stored('x', '2026-10-01', -100)],
      true,
    );
    expect(r.fresh).toHaveLength(1);
  });
});
