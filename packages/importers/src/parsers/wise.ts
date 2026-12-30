import type { RawTransaction } from '@moneytracker/shared';
import { parseCsv } from '../csv.ts';
import { cadRates } from '../fx.ts';
import type { Parser } from '../types.ts';

export type WiseRow = Omit<RawTransaction, 'original'> & {
  id: string;
  currency: string;
  originalCents: number;
  wiseRateToCad?: number; // Wise's own rate, when the row was a conversion to CAD
};

const toCents = (s: string) => Math.round(Number(s) * 100);

/** "26-12-2026" → "2026-12-26" */
function isoDate(ddmmyyyy: string): string {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(ddmmyyyy.trim());
  if (!m) throw new Error(`Unexpected Wise date "${ddmmyyyy}"`);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Converts Wise statement rows (one balance currency) to our raw format, before CAD conversion. */
export function wiseRows(records: Record<string, string>[], accountId: string): WiseRow[] {
  return records.map((r) => {
    const wiseId = r['TransferWise ID']?.trim();
    if (!wiseId) throw new Error('Row without a "TransferWise ID" — is this a Wise statement CSV?');
    const amount = r['Amount'] ?? '';
    if (!/^-?\d+(\.\d+)?$/.test(amount.trim()))
      throw new Error(`Bad amount "${amount}" (${wiseId})`);

    const merchant = r['Merchant']?.trim();
    const reference = r['Payment Reference']?.trim();
    const description = merchant || r['Description']!.replace(/ with reference.*$/s, '').trim();
    const extra = merchant ? r['Description']!.trim() : reference;
    const rate = Number(r['Exchange Rate']);

    return {
      id: `wise:${wiseId}`,
      accountId,
      date: isoDate(r['Date']!),
      description,
      ...(extra && extra !== description ? { descriptionExtra: extra } : {}),
      amountCents: 0, // filled in by the CAD conversion
      currency: r['Currency']!.trim(),
      originalCents: toCents(amount),
      ...(r['Exchange To'] === 'CAD' && rate > 0 ? { wiseRateToCad: rate } : {}),
      source: 'csv' as const,
    };
  });
}

/** The statement's closing balance: "Running Balance" of the most recent row. */
export function latestBalance(
  records: Record<string, string>[],
): { cents: number; currency: string; at: string } | null {
  // "26-12-2026 18:43:43.981" → "2026-12-26T18:43:43.981" (sortable, Wise's local time)
  const stamp = (r: Record<string, string>) => {
    const [date = '', time = ''] = (r['Date Time'] || r['Date'] || '').trim().split(' ');
    return `${isoDate(date)}T${time || '00:00:00'}`;
  };
  let latest: Record<string, string> | undefined;
  for (const r of records) if (!latest || stamp(r) > stamp(latest)) latest = r;
  const balance = latest?.['Running Balance']?.trim();
  if (!latest || !balance || Number.isNaN(Number(balance))) return null;
  return { cents: toCents(balance), currency: latest['Currency']!.trim(), at: stamp(latest) };
}

/**
 * Wise statement CSV for one balance currency. Amounts are converted to CAD with Wise's own
 * rate when the row was a conversion to CAD, else the Bank of Canada daily rate; the original
 * amount, currency and rate are kept on each row.
 */
export const wiseCsv: Parser = {
  id: 'wise-csv',
  label: 'Wise – CSV statement',
  accept: '.csv',
  needsAccount: true,
  async parse(data, { accountId = '' }) {
    const records = parseCsv(new TextDecoder().decode(data));
    const rows = wiseRows(records, accountId);
    if (!rows.length) throw new Error('No transactions in that file');
    const currencies = new Set(rows.map((r) => r.currency));
    if (currencies.size > 1) throw new Error(`Mixed currencies: ${[...currencies].join(', ')}`);

    const dates = rows.map((r) => r.date).sort();
    const rateOn = await cadRates([...currencies][0]!, dates[0]!, dates.at(-1)!);
    const converted = rows.map(({ currency, originalCents, wiseRateToCad, ...row }) => {
      const rate = wiseRateToCad ?? rateOn(row.date);
      return {
        ...row,
        amountCents: Math.round(originalCents * rate),
        ...(currency === 'CAD' ? {} : { original: { amountCents: originalCents, currency, rate } }),
      };
    });

    const closing = latestBalance(records);
    const rate = closing ? rateOn(closing.at.slice(0, 10)) : 1;
    return {
      rows: converted,
      period: { from: dates[0]!, to: dates.at(-1)! },
      ...(closing && {
        closingBalance: {
          cents: Math.round(closing.cents * rate),
          ...(closing.currency === 'CAD'
            ? {}
            : { original: { amountCents: closing.cents, currency: closing.currency, rate } }),
          asOf: closing.at,
        },
      }),
    };
  },
};
