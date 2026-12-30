import {
  createCategorizer,
  mergeTransactions,
  type AccountBalance,
  type RawTransaction,
  type Transaction,
} from '@moneytracker/shared';
import { assignIds } from '@moneytracker/shared/id';
import {
  FILES,
  acquireLock,
  backupTransactions,
  loadConfig,
  loadRules,
  loadState,
  loadTransactions,
  writeJsonAtomic,
} from '@moneytracker/shared/store';
import { PARSERS } from './parsers/index.ts';

export type ImportResult = {
  accountId: string;
  accountName: string;
  newAccount: boolean; // the account wasn't in config.json (added on import)
  period?: { from: string; to: string };
  rows: number; // transactions in the file
  added: number; // new to the data (or that would be, on a dry run)
  alreadyImported: number; // same id already stored (file imported before)
  duplicates: number; // same account, date and amount already stored from another source
  closingBalance?: AccountBalance;
  sample: Transaction[]; // first few new rows
};

const SAMPLE = 5;

/**
 * Rows without a stable id are matched to stored transactions of the same account, date and
 * amount (one for one), so a statement covering days that were already scraped adds nothing twice.
 */
export function dropDuplicates<T extends RawTransaction & { id: string }>(
  incoming: T[],
  existing: Transaction[],
  stableIds: boolean,
) {
  const known = new Set(existing.map((t) => t.id));
  const fresh = incoming.filter((r) => !known.has(r.id));
  if (stableIds) return { fresh, duplicates: 0, alreadyImported: incoming.length - fresh.length };

  const incomingIds = new Set(incoming.map((r) => r.id));
  const key = (t: { accountId: string; date: string; amountCents: number }) =>
    `${t.accountId}|${t.date}|${t.amountCents}`;
  const available = new Map<string, number>();
  for (const t of existing) {
    if (incomingIds.has(t.id)) continue; // already matched by id
    available.set(key(t), (available.get(key(t)) ?? 0) + 1);
  }
  const kept = fresh.filter((r) => {
    const n = available.get(key(r)) ?? 0;
    if (n > 0) available.set(key(r), n - 1);
    return n === 0;
  });
  return {
    fresh: kept,
    duplicates: fresh.length - kept.length,
    alreadyImported: incoming.length - fresh.length,
  };
}

/** Parses a statement file and merges it into the data (or only reports what would change). */
export async function importStatement(opts: {
  parser: string;
  data: Uint8Array;
  accountId?: string;
  dryRun?: boolean;
}): Promise<ImportResult> {
  const parser = PARSERS.find((p) => p.id === opts.parser);
  if (!parser) throw new Error(`Unknown parser "${opts.parser}"`);
  if (parser.needsAccount && !opts.accountId) throw new Error(`${parser.label} needs an account`);

  const parsed = await parser.parse(opts.data, { accountId: opts.accountId });
  const accountId = (parser.needsAccount ? opts.accountId : parsed.accountId) ?? opts.accountId;
  if (!accountId || !/^\d{4}$/.test(accountId))
    throw new Error("Couldn't tell which account this statement is for");
  if (!parsed.rows.length) throw new Error('No transactions in that file');

  const stableIds = parsed.rows.every((r) => r.id);
  const withAccount = parsed.rows.map((r) => ({ ...r, accountId }));
  const incoming = stableIds
    ? (withAccount as (RawTransaction & { id: string })[])
    : assignIds(withAccount).map((r) => ({ ...r, id: `${parser.id}:${r.id}` }));

  const release = opts.dryRun ? null : await acquireLock();
  try {
    const config = await loadConfig();
    const account = config.accounts[accountId];
    const accountName = account?.name ?? parsed.accountName ?? `Account ${accountId}`;
    const existing = await loadTransactions();
    const { fresh, duplicates, alreadyImported } = dropDuplicates(incoming, existing, stableIds);
    const categorize = createCategorizer(await loadRules());
    const { merged, added } = mergeTransactions(
      existing,
      fresh,
      categorize,
      new Date().toISOString(),
    );

    if (!opts.dryRun) {
      if (!account) {
        config.accounts[accountId] = {
          name: accountName,
          type: parsed.accountType ?? 'debit',
          rbcAccountId: '',
          enabled: true,
          source: 'manual',
        };
        await writeJsonAtomic(FILES.config, config);
      }
      if (added.length) {
        await backupTransactions();
        await writeJsonAtomic(FILES.transactions, merged);
      }
      // Keep the newest balance: an older statement mustn't overwrite a fresher one.
      const closing = parsed.closingBalance;
      const state = await loadState();
      const stored = state.balances?.[accountId];
      if (closing && (!stored || closing.asOf > stored.asOf)) {
        state.balances = { ...state.balances, [accountId]: closing };
        await writeJsonAtomic(FILES.state, state);
      }
    }

    return {
      accountId,
      accountName,
      newAccount: !account,
      ...(parsed.period && { period: parsed.period }),
      rows: incoming.length,
      added: added.length,
      alreadyImported,
      duplicates,
      ...(parsed.closingBalance && { closingBalance: parsed.closingBalance }),
      sample: added.slice(0, SAMPLE),
    };
  } finally {
    await release?.();
  }
}
