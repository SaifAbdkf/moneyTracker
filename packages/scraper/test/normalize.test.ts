import { describe, expect, it } from 'vitest';
import { normalizeRow } from '../src/normalize.ts';
import type { RbcRow } from '../src/rbc-api.ts';

const row = (extra?: Partial<RbcRow>): RbcRow => ({
  bookingDate: '2026-12-21',
  amount: 16.13,
  creditDebitIndicator: 'DEBIT',
  description: ['Achat Interac sans contact - 1234', 'DOLLARAMA # 6'],
  merchantName: null,
  transactionOffsetKey: 'k1',
  transactionId: 't1',
  isIntradayTransaction: false,
  ...extra,
});

describe('normalizeRow', () => {
  it('maps DEBIT to negative cents and splits description lines', () => {
    expect(normalizeRow(row(), '8315', 'debit')).toEqual({
      accountId: '8315',
      date: '2026-12-21',
      description: 'Achat Interac sans contact - 1234',
      descriptionExtra: 'DOLLARAMA # 6',
      amountCents: -1613,
      rbcId: 'k1',
      source: 'json',
    });
  });

  it('maps CREDIT to positive cents', () => {
    expect(
      normalizeRow(row({ creditDebitIndicator: 'CREDIT', amount: 3117.25 }), '8943', 'credit')!
        .amountCents,
    ).toBe(311725);
  });

  it('avoids float rounding errors', () => {
    expect(normalizeRow(row({ amount: 0.29 }), '8315', 'debit')!.amountCents).toBe(-29);
  });

  it('skips intraday (pending) rows', () => {
    expect(normalizeRow(row({ isIntradayTransaction: true }), '8315', 'debit')).toBeNull();
  });

  it('only uses offset key as id for debit accounts', () => {
    expect(normalizeRow(row(), '8943', 'credit')).not.toHaveProperty('rbcId');
  });

  it('falls back to merchantName when description is empty', () => {
    const r = normalizeRow(
      row({ description: null, merchantName: 'SP TLDR NEWS' }),
      '8943',
      'credit',
    );
    expect(r!.description).toBe('SP TLDR NEWS');
    expect(r).not.toHaveProperty('descriptionExtra');
  });
});
