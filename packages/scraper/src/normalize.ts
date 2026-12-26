import type { AccountType, RawTransaction } from '@moneytracker/shared';
import type { RbcRow } from './rbc-api.ts';

/**
 * Converts an RBC API row to our format, or null if it should be skipped (pending).
 * RBC amounts are always positive; DEBIT means money out.
 */
export function normalizeRow(
  row: RbcRow,
  accountId: string,
  type: AccountType,
): RawTransaction | null {
  if (row.isIntradayTransaction) return null; // not yet posted

  const lines = (row.description ?? []).map((l) => l.trim()).filter(Boolean);
  const description = lines[0] ?? row.merchantName?.trim() ?? '(no description)';
  const extra = lines.slice(1).join(' ');

  const cents = Math.round(row.amount * 100);
  return {
    accountId,
    date: row.bookingDate,
    description,
    ...(extra ? { descriptionExtra: extra } : {}),
    amountCents: row.creditDebitIndicator === 'DEBIT' ? -cents : cents,
    // Chequing offset keys were verified stable across sessions; Visa's transactionId isn't yet,
    // so Visa rows fall back to the content hash in assignIds().
    ...(type === 'debit' && row.transactionOffsetKey ? { rbcId: row.transactionOffsetKey } : {}),
    source: 'json',
  };
}
