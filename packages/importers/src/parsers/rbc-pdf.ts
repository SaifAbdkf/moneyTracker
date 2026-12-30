import type { Parser, ParsedStatement } from '../types.ts';
import { pdfLines, type PdfCell, type PdfLine } from '../pdf.ts';

// RBC chequing/savings eStatement ("Relevé de votre compte" / "Your account statement").
// Reads the "Détails de l'activité du compte" table by column position: a row's description
// may span several lines, and its amount sits on the last one.

const MONTHS: Record<string, number> = {
  janv: 1,
  jan: 1,
  févr: 2,
  fevr: 2,
  feb: 2,
  mars: 3,
  mar: 3,
  avr: 4,
  apr: 4,
  mai: 5,
  may: 5,
  juin: 6,
  jun: 6,
  juil: 7,
  jul: 7,
  août: 8,
  aout: 8,
  aug: 8,
  sept: 9,
  sep: 9,
  oct: 10,
  nov: 11,
  déc: 12,
  dec: 12,
};
const month = (word: string) =>
  MONTHS[word.toLowerCase().replace(/\.$/, '').slice(0, 4)] ??
  MONTHS[word.toLowerCase().slice(0, 3)];

const HEADERS = {
  date: /^date$/i,
  description: /^description$/i,
  withdrawals: /^(retraits|withdrawals|cheques & debits)/i,
  deposits: /^(dépôts|deposits)/i,
  balance: /^(solde|balance)/i,
};
const OPENING = /^(solde d'ouverture|opening balance)/i;
const CLOSING = /^(solde de clôture|closing balance)/i;
const AMOUNT_FR = /^\d{1,3}(?:[ \u00a0\u202f]\d{3})*,\d{2}$/;
const AMOUNT_EN = /^\d{1,3}(?:,\d{3})*\.\d{2}$/;

function cents(text: string): number | null {
  if (AMOUNT_FR.test(text))
    return Math.round(Number(text.replace(/[ \u00a0\u202f]/g, '').replace(',', '.')) * 100);
  if (AMOUNT_EN.test(text)) return Math.round(Number(text.replace(/,/g, '')) * 100);
  return null;
}

/** "8 sept" or "Sep 8" → [month, day] */
function dayMonth(text: string): [number, number] | null {
  let m = /^(\d{1,2}) (\p{L}+\.?)$/u.exec(text);
  if (m && month(m[2]!)) return [month(m[2]!)!, Number(m[1])];
  m = /^(\p{L}+\.?) (\d{1,2})$/u.exec(text);
  if (m && month(m[1]!)) return [month(m[1]!)!, Number(m[2])];
  return null;
}

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** "Du 2 septembre 2026 au 2 octobre 2026" / "From September 2, 2026 to October 2, 2026" */
function period(text: string): { from: string; to: string } | null {
  const fr = /Du (\d{1,2}) (\p{L}+) (\d{4}) au (\d{1,2}) (\p{L}+) (\d{4})/u.exec(text);
  if (fr) {
    const [, d1, m1, y1, d2, m2, y2] = fr;
    if (month(m1!) && month(m2!))
      return { from: iso(+y1!, month(m1!)!, +d1!), to: iso(+y2!, month(m2!)!, +d2!) };
  }
  const en = /From (\p{L}+) (\d{1,2}), (\d{4}) to (\p{L}+) (\d{1,2}), (\d{4})/u.exec(text);
  if (en) {
    const [, m1, d1, y1, m2, d2, y2] = en;
    if (month(m1!) && month(m2!))
      return { from: iso(+y1!, month(m1!)!, +d1!), to: iso(+y2!, month(m2!)!, +d2!) };
  }
  return null;
}

type Columns = {
  date: number; // left edge of each header
  description: number;
  amountsStart: number; // left edge of the first amount header; description text ends before it
  amounts: { key: AmountKey; right: number }[];
};
type AmountKey = 'withdrawals' | 'deposits' | 'balance';

function findColumns(line: PdfLine): Columns | null {
  const find = (re: RegExp) => line.cells.find((c) => re.test(c.text));
  const date = find(HEADERS.date);
  const description = find(HEADERS.description);
  const w = find(HEADERS.withdrawals);
  const d = find(HEADERS.deposits);
  const b = find(HEADERS.balance);
  if (!date || !description || !w || !d || !b) return null;
  return {
    date: date.x,
    description: description.x,
    amountsStart: Math.min(w.x, d.x, b.x),
    amounts: [
      { key: 'withdrawals', right: w.right },
      { key: 'deposits', right: d.right },
      { key: 'balance', right: b.right },
    ],
  };
}

/** Amount column whose header's right edge is nearest this (right-aligned) number. */
const amountColumn = (cols: Columns, cell: PdfCell): AmountKey =>
  cols.amounts.reduce((best, c) =>
    Math.abs(c.right - cell.right) < Math.abs(best.right - cell.right) ? c : best,
  ).key;

/** Pure part of the parser, on already-extracted lines (so tests don't need a PDF). */
export function parseRbcStatement(pages: PdfLine[][]): ParsedStatement {
  const allText = pages.flatMap((p) => p.map((l) => l.cells.map((c) => c.text).join(' ')));
  const span = allText.map(period).find(Boolean);
  if (!span) throw new Error('No statement period found — is this an RBC account statement PDF?');
  const accountMatch = allText.join('\n').match(/\b\d{5}-(\d{7})\b/);

  const [fromY, fromM] = [Number(span.from.slice(0, 4)), Number(span.from.slice(5, 7))];
  const toY = Number(span.to.slice(0, 4));
  // Rows show no year: months before the start month belong to the closing year (Dec → Jan).
  const yearOf = (m: number) => (m >= fromM ? fromY : toY);

  const rows: ParsedStatement['rows'] = [];
  let opening: number | null = null;
  let closing: number | null = null;
  let date: string | null = null;
  let desc: string[] = [];

  for (const page of pages) {
    let cols: Columns | null = null;
    for (const line of page) {
      if (!cols) {
        cols = findColumns(line);
        continue;
      }
      if (closing !== null) break;
      const amounts: Partial<Record<AmountKey, number>> = {};
      const text: string[] = [];
      for (const cell of line.cells) {
        if (cell.x < cols.date - 8) continue; // margin codes
        const value = cents(cell.text);
        if (cell.x < cols.description - 4) {
          const dm = dayMonth(cell.text);
          if (dm) date = iso(yearOf(dm[0]), dm[0], dm[1]);
        } else if (cell.x < cols.amountsStart) {
          text.push(cell.text);
        } else if (value !== null) {
          amounts[amountColumn(cols, cell)] = value;
        } // anything else right of the descriptions ("1 de 2") is page furniture
      }
      const label = text.join(' ');
      if (OPENING.test(label)) {
        opening = amounts.balance ?? null;
        continue;
      }
      if (CLOSING.test(label)) {
        closing = amounts.balance ?? null;
        continue;
      }
      if (label) desc.push(label);
      const amount =
        amounts.withdrawals !== undefined
          ? -amounts.withdrawals
          : amounts.deposits !== undefined
            ? amounts.deposits
            : null;
      if (amount === null) continue;
      if (!date) throw new Error(`Row "${desc.join(' ')}" has no date`);
      const [description = '(no description)', ...extra] = desc;
      rows.push({
        accountId: '', // filled in by the importer
        date,
        description,
        ...(extra.length ? { descriptionExtra: extra.join(' ') } : {}),
        amountCents: amount,
        source: 'pdf',
      });
      desc = [];
    }
  }

  if (opening === null || closing === null)
    throw new Error('Opening/closing balance not found — the statement layout may have changed');
  const net = rows.reduce((sum, r) => sum + r.amountCents, 0);
  if (opening + net !== closing) {
    const f = (c: number) => (c / 100).toFixed(2);
    throw new Error(
      `Rows don't add up: ${f(opening)} + ${f(net)} ≠ closing ${f(closing)}. ` +
        'Some lines were misread — the statement layout may have changed.',
    );
  }

  return {
    ...(accountMatch ? { accountId: accountMatch[1]!.slice(-4) } : {}),
    accountType: 'debit',
    accountName: 'RBC',
    rows,
    closingBalance: { cents: closing, asOf: `${span.to}T23:59:59` },
    period: span,
  };
}

export const rbcPdf: Parser = {
  id: 'rbc-pdf',
  label: 'RBC – PDF statement (chequing/savings)',
  accept: '.pdf',
  needsAccount: false,
  parse: async (data) => parseRbcStatement(await pdfLines(data)),
};
