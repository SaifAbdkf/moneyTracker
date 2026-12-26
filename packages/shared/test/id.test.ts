import { describe, expect, it } from 'vitest';
import { assignIds } from '../src/id.ts';
import type { RawTransaction } from '../src/types.ts';

const row = (extra?: Partial<RawTransaction>): RawTransaction => ({
  accountId: '1234',
  date: '2026-12-21',
  description: 'TIM HORTONS #1',
  amountCents: -350,
  source: 'html',
  ...extra,
});

describe('assignIds', () => {
  it('is stable across runs', () => {
    expect(assignIds([row()])[0]!.id).toBe(assignIds([row()])[0]!.id);
  });

  it('keeps identical same-day transactions distinct', () => {
    const [a, b] = assignIds([row(), row()]);
    expect(a!.id).not.toBe(b!.id);
  });

  it('occurrence index is per identical key, so unrelated rows do not shift ids', () => {
    const alone = assignIds([row()])[0]!.id;
    const withOthers = assignIds([row({ description: 'METRO' }), row()])[1]!.id;
    expect(withOthers).toBe(alone);
  });

  it('prefers RBC ids', () => {
    expect(assignIds([row({ rbcId: 'abc' })])[0]!.id).toBe('rbc:abc');
  });

  it('different fields produce different ids', () => {
    const base = assignIds([row()])[0]!.id;
    expect(assignIds([row({ amountCents: -351 })])[0]!.id).not.toBe(base);
    expect(assignIds([row({ accountId: '5678' })])[0]!.id).not.toBe(base);
  });
});
