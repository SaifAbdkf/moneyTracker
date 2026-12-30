import { describe, expect, it } from 'vitest';
import type { PdfLine } from '../src/pdf.ts';
import { parseRbcStatement } from '../src/parsers/rbc-pdf.ts';

// Lines as pdfLines() returns them, laid out like an RBC "Relevé de votre compte" (made-up data).
const cell = (x: number, text: string, right = x + text.length * 5) => ({ x, right, text });
const line = (...cells: ReturnType<typeof cell>[]): PdfLine => ({ y: 0, cells });
const HEADER = line(
  cell(45, 'Date'),
  cell(90, 'Description'),
  cell(335, 'Retraits ($)', 373),
  cell(430, 'Dépôts ($)', 465),
  cell(562, 'Solde ($)', 593),
);
const out = (x: number, amount: string) => cell(x, amount, 374);
const dep = (amount: string) => cell(440, amount, 465);
const bal = (amount: string) => cell(555, amount, 590);

const page1: PdfLine[] = [
  line(cell(434, 'Du 20 décembre 2026 au 19 janvier 2027')),
  line(cell(394, 'Votre numéro de compte :'), cell(536, '00081-1234567')),
  HEADER,
  line(cell(90, "Solde d'ouverture"), bal('1 000,00')),
  line(cell(45, '28 déc'), cell(90, 'Achat Interac sans contact - 1111')),
  line(cell(98, 'CAFE TEST'), out(356, '4,50')),
  line(cell(90, 'Achat Interac sans contact - 2222')),
  line(cell(98, 'CAFE TEST'), out(356, '4,50'), bal('991,00')),
  line(cell(22, 'RBPDA10020 - 0661704 HRI')), // margin code: ignored
  line(cell(567, '1 de 2')), // page number: ignored
];
const page2: PdfLine[] = [
  line(cell(406, 'Du 20 décembre 2026 au 19 janvier 2027')), // repeated page header
  HEADER,
  line(cell(45, '3 janv'), cell(90, 'Dépôt auto - virements par courriel'), dep('1 234,56')),
  line(cell(45, '19 janv'), cell(90, 'Frais mensuels'), out(356, '12,95'), bal('2 212,61')),
  line(cell(90, 'Solde de clôture'), bal('2 212,61')),
  line(cell(18, 'Renseignements importants sur votre compte')), // after the table: ignored
];

describe('RBC PDF statement', () => {
  it('reads rows by column, joins wrapped descriptions, and rolls the year over', () => {
    const s = parseRbcStatement([page1, page2]);
    expect(s.accountId).toBe('4567');
    expect(s.period).toEqual({ from: '2026-12-20', to: '2027-01-19' });
    expect(s.closingBalance).toEqual({ cents: 221261, asOf: '2027-01-19T23:59:59' });
    expect(s.rows.map((r) => [r.date, r.amountCents, r.description, r.descriptionExtra])).toEqual([
      ['2026-12-28', -450, 'Achat Interac sans contact - 1111', 'CAFE TEST'],
      ['2026-12-28', -450, 'Achat Interac sans contact - 2222', 'CAFE TEST'],
      ['2027-01-03', 123456, 'Dépôt auto - virements par courriel', undefined],
      ['2027-01-19', -1295, 'Frais mensuels', undefined],
    ]);
  });

  it("refuses a statement whose rows don't add up to the closing balance", () => {
    const misread = page2.map((l) =>
      l.cells.some((c) => c.text === 'Frais mensuels')
        ? line(cell(45, '19 janv'), cell(90, 'Frais mensuels'), out(356, '21,95'))
        : l,
    );
    expect(() => parseRbcStatement([page1, misread])).toThrow(/don't add up/);
  });

  it('rejects files that are not RBC statements', () => {
    expect(() => parseRbcStatement([[line(cell(10, 'Hello'))]])).toThrow(/statement period/);
  });
});
