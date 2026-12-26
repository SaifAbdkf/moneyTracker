import { describe, expect, it } from 'vitest';
import { redactJson, redactText } from '../src/redact.ts';

describe('redact', () => {
  it('masks account and card numbers to last 4', () => {
    expect(redactText('Chequing 01234-5678901')).toBe('Chequing ••••8901');
    expect(redactText('VISA 4510 1234 5678 9012')).toBe('VISA ••••9012');
    expect(redactText('card 451012******9012')).toBe('card ••••9012');
  });

  it('leaves short numbers and amounts alone', () => {
    expect(redactText('METRO #123 $1,234.56 on 2026-12-21')).toBe(
      'METRO #123 $1,234.56 on 2026-12-21',
    );
  });

  it('redacts JSON strings but not numbers', () => {
    expect(redactJson({ acct: '12345678901', ts: 1766275200000, amt: -12.5 })).toEqual({
      acct: '••••8901',
      ts: 1766275200000,
      amt: -12.5,
    });
  });
});
