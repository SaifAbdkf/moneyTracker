import { createHash } from 'node:crypto';
import type { RawTransaction } from './types.ts';

// Node-only (uses node:crypto); imported via "@moneytracker/shared/id" so the web bundle never pulls it in.

/**
 * Assigns a stable id to each row of one scrape batch.
 * Uses RBC's own id when available; otherwise hashes the row's fields plus an occurrence
 * index, so two identical transactions on the same day (e.g. two coffees) stay distinct.
 * Relies on RBC returning rows in a stable order across overlapping scrapes.
 */
export function assignIds<T extends RawTransaction>(rows: T[]): (T & { id: string })[] {
  const occurrences = new Map<string, number>();
  return rows.map((row) => {
    if (row.rbcId) return { ...row, id: `rbc:${row.rbcId}` };
    const key = [
      row.accountId,
      row.date,
      row.amountCents,
      row.description.trim(),
      (row.descriptionExtra ?? '').trim(),
    ].join('|');
    const n = occurrences.get(key) ?? 0;
    occurrences.set(key, n + 1);
    const id = createHash('sha256').update(`${key}|${n}`).digest('hex');
    return { ...row, id };
  });
}
