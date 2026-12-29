import type { RawTransaction, Transaction } from '@moneytracker/shared';

/**
 * Inserts rows whose id isn't stored yet; existing transactions (and their overrides) are untouched.
 * Result is sorted newest first.
 */
export function mergeTransactions(
  existing: Transaction[],
  incoming: (RawTransaction & { id: string })[],
  categorize: (t: RawTransaction) => string,
  now: string,
): { merged: Transaction[]; added: Transaction[] } {
  const known = new Set(existing.map((t) => t.id));
  const added: Transaction[] = [];
  for (const row of incoming) {
    if (known.has(row.id)) continue;
    known.add(row.id);
    added.push({
      id: row.id,
      accountId: row.accountId,
      date: row.date,
      description: row.description,
      ...(row.descriptionExtra ? { descriptionExtra: row.descriptionExtra } : {}),
      amountCents: row.amountCents,
      ...(row.original ? { original: row.original } : {}),
      category: categorize(row),
      source: row.source,
      scrapedAt: now,
    });
  }
  const merged = [...existing, ...added].sort(
    (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );
  return { merged, added };
}
