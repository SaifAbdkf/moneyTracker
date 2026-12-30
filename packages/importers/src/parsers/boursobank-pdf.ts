import { cadRates } from '../fx.ts';
import { pdfLines, type PdfCell, type PdfLine } from '../pdf.ts';
import type { ParsedStatement, Parser } from '../types.ts';

// BoursoBank (Boursorama) "Extrait de votre compte en EUR". Reads the "MOUVEMENTS EN EUR" table
// by column position. Unlike RBC, a row's amount sits on its first (dated) line; the indented
// lines under it (sender, "Rèf", "RUM"…) are extra description.

const DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const LEADING_DATE = /^(\d{2}\/\d{2}\/\d{4}) +(.+)$/; // date and label in one text run
const AMOUNT = /^\d{1,3}(?:\.\d{3})*,\d{2}$/; // "1.092,38"
const OPENING = /^SOLDE AU/i;
const CLOSING = /^Nouveau solde/i;
const FOOTER = /^(A réception d'un extrait|A défaut d'observation)/i;

const cents = (text: string) => Math.round(Number(text.replace(/\./g, '').replace(',', '.')) * 100);
const iso = (ddmmyyyy: string) => {
  const [, d, m, y] = DATE.exec(ddmmyyyy)!;
  return `${y}-${m}-${d}`;
};

type Columns = { label: number; value: number; debitRight: number; creditRight: number };

function findColumns(line: PdfLine): Columns | null {
  const find = (re: RegExp) => line.cells.find((c) => re.test(c.text));
  const label = find(/^Libellé$/i);
  const value = find(/^Valeur$/i);
  const debit = find(/^Débit$/i);
  const credit = find(/^Crédit$/i);
  if (!label || !value || !debit || !credit) return null;
  return { label: label.x, value: value.x, debitRight: debit.right, creditRight: credit.right };
}

/** Debit amounts are negative; the column is the header whose right edge is nearest. */
const signed = (cols: Columns, cell: PdfCell) =>
  Math.abs(cell.right - cols.debitRight) < Math.abs(cell.right - cols.creditRight)
    ? -cents(cell.text)
    : cents(cell.text);

/** Typical distance between consecutive lines on a page, to spot the gap before the footer. */
function lineSpacing(page: PdfLine[]): number {
  const gaps = page
    .slice(1)
    .map((l, i) => page[i]!.y - l.y)
    .filter((g) => g > 0)
    .sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] ?? 10;
}

/** Pure part of the parser: amounts in the account's currency (EUR), on already-extracted lines. */
export function parseBoursoStatement(pages: PdfLine[][]) {
  const allText = pages.flatMap((p) => p.map((l) => l.cells.map((c) => c.text).join('  ')));
  const joined = allText.join('\n');
  const period = /du (\d{2}\/\d{2}\/\d{4}) au (\d{2}\/\d{2}\/\d{4})/.exec(joined);
  if (!period || !/BOURSO/i.test(joined))
    throw new Error('No statement period found — is this a BoursoBank account statement PDF?');
  // RIB: "40618  80356  00012345678  86" (bank, branch, account, key)
  const account = /\b\d{5} +\d{5} +(\d{11}) +\d{2}\b/.exec(joined);
  const currency = /Extrait de votre compte en ([A-Z]{3})/.exec(joined)?.[1] ?? 'EUR';

  type Row = { date: string; label: string; extra: string[]; cents: number };
  const rows: Row[] = [];
  let opening: number | null = null;
  let closing: number | null = null;

  pages: for (const page of pages) {
    const spacing = lineSpacing(page);
    let cols: Columns | null = null;
    let current: Row | null = null;
    let lastY = 0;
    for (const line of page) {
      if (!cols) {
        cols = findColumns(line);
        lastY = line.y;
        continue;
      }
      const gap = lastY - line.y;
      lastY = line.y;

      let date: string | null = null;
      const label: string[] = [];
      let amount: number | null = null;
      for (const cell of line.cells) {
        const lead = LEADING_DATE.exec(cell.text);
        if (cell.x < cols.label && DATE.test(cell.text)) date = iso(cell.text);
        else if (cell.x < cols.label && lead) {
          date = iso(lead[1]!);
          label.push(lead[2]!);
        } else if (cell.right > cols.value + 30 && AMOUNT.test(cell.text)) {
          amount = signed(cols, cell);
        } else if (!DATE.test(cell.text) && cell.x < cols.value - 4) {
          label.push(cell.text);
        } // a bare date right of the label is the "Valeur" (value date) column: ignored
      }
      const text = label.join(' ');

      if (OPENING.test(text)) {
        opening = amount;
        continue;
      }
      if (CLOSING.test(text)) {
        closing = amount;
        break pages;
      }
      if (date && amount !== null) {
        current = { date, label: text, extra: [], cents: amount };
        rows.push(current);
      } else if (!date && amount === null && text && current && !FOOTER.test(text)) {
        // Indented lines right under a row belong to it; a wide gap means the table ended.
        if (gap <= spacing * 1.6) current.extra.push(text);
        else current = null;
      } else {
        current = null;
      }
    }
  }

  if (opening === null || closing === null)
    throw new Error('Opening/closing balance not found — the statement layout may have changed');
  const net = rows.reduce((sum, r) => sum + r.cents, 0);
  if (opening + net !== closing) {
    const f = (c: number) => (c / 100).toFixed(2);
    throw new Error(
      `Rows don't add up: ${f(opening)} + ${f(net)} ≠ closing ${f(closing)}. ` +
        'Some lines were misread — the statement layout may have changed.',
    );
  }

  return {
    accountId: account?.[1]!.slice(-4),
    currency,
    period: { from: iso(period[1]!), to: iso(period[2]!) },
    closingCents: closing,
    rows: rows.map((r) => ({
      date: r.date,
      description: r.label.replace(/\s+/g, ' ').trim(),
      ...(r.extra.length ? { descriptionExtra: r.extra.join(' ') } : {}),
      cents: r.cents,
    })),
  };
}

export const boursobankPdf: Parser = {
  id: 'boursobank-pdf',
  label: 'BoursoBank – PDF statement (EUR)',
  accept: '.pdf',
  needsAccount: false,
  async parse(data): Promise<ParsedStatement> {
    const s = parseBoursoStatement(await pdfLines(data));
    // Converted to CAD with the Bank of Canada daily rate; the original amount is kept.
    const rateOn = await cadRates(s.currency, s.period.from, s.period.to);
    const original = (cents: number, date: string) =>
      s.currency === 'CAD'
        ? {}
        : { original: { amountCents: cents, currency: s.currency, rate: rateOn(date) } };
    return {
      ...(s.accountId && { accountId: s.accountId }),
      accountType: 'debit',
      accountName: 'BoursoBank',
      period: s.period,
      rows: s.rows.map((r) => ({
        accountId: '',
        date: r.date,
        description: r.description,
        ...(r.descriptionExtra && { descriptionExtra: r.descriptionExtra }),
        amountCents: Math.round(r.cents * rateOn(r.date)),
        ...original(r.cents, r.date),
        source: 'pdf',
      })),
      closingBalance: {
        cents: Math.round(s.closingCents * rateOn(s.period.to)),
        ...original(s.closingCents, s.period.to),
        asOf: `${s.period.to}T23:59:59`,
      },
    };
  },
};
