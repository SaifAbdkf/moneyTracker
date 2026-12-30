import { describe, expect, it } from 'vitest';
import { parseCsv } from '../src/csv.ts';
import { wiseRows } from '../src/parsers/wise.ts';

const CSV = `\uFEFF"TransferWise ID",Date,Amount,Currency,Description,"Payment Reference","Exchange To","Exchange Rate",Merchant
TRANSFER-1,26-12-2026,70.00,EUR,"Received money from M X with reference part airbnb, 4","part airbnb, 4",,,
CARD-2,02-11-2026,-8.97,EUR,"Card transaction of 13.98 CAD issued by Lyft","",CAD,1.56583,"Lyft ""Std"""
`;

describe('wise import', () => {
  it('parses quoted fields, escaped quotes and a BOM', () => {
    const rows = parseCsv(CSV);
    expect(rows).toHaveLength(2);
    expect(rows[0]!['TransferWise ID']).toBe('TRANSFER-1');
    expect(rows[0]!['Payment Reference']).toBe('part airbnb, 4');
    expect(rows[1]!['Merchant']).toBe('Lyft "Std"');
  });

  it('maps rows with stable ids, ISO dates and Wise CAD rates', () => {
    const [transfer, card] = wiseRows(parseCsv(CSV), '7911');
    expect(transfer).toMatchObject({
      id: 'wise:TRANSFER-1',
      date: '2026-12-26',
      description: 'Received money from M X',
      descriptionExtra: 'part airbnb, 4',
      originalCents: 7000,
      currency: 'EUR',
      source: 'csv',
    });
    expect(transfer).not.toHaveProperty('wiseRateToCad');
    expect(card).toMatchObject({
      description: 'Lyft "Std"',
      descriptionExtra: 'Card transaction of 13.98 CAD issued by Lyft',
      originalCents: -897,
      wiseRateToCad: 1.56583,
    });
  });
});
