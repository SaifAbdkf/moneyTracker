// npm run import:wise -- <statement.csv> [--account 7911]
// Imports a Wise statement CSV into data/transactions.json. Amounts are converted to CAD
// (Wise's own rate when the row was a conversion to CAD, else the Bank of Canada daily rate);
// the original amount, currency and rate are kept on each row. Re-importing is safe.
import fs from 'node:fs/promises';
import { createCategorizer } from '@moneytracker/shared';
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
import { cadRates } from './fx.ts';
import { mergeTransactions } from './merge.ts';
import { latestBalance, parseCsv, wiseRows } from './wise.ts';

const DEFAULT_ACCOUNT = '7911';

function parseArgs(argv: string[]) {
  const i = argv.indexOf('--account');
  const account = i === -1 ? DEFAULT_ACCOUNT : argv[i + 1];
  const file = argv.find((a, j) => !a.startsWith('--') && (i === -1 || j !== i + 1));
  if (!file) throw new Error('Usage: npm run import:wise -- <statement.csv> [--account 7911]');
  if (!account || !/^\d{4}$/.test(account)) throw new Error('--account expects 4 digits');
  return { file, account };
}

async function main() {
  const { file, account } = parseArgs(process.argv.slice(2));
  const config = await loadConfig();
  const acct = config.accounts[account];
  if (!acct) throw new Error(`Account ${account} isn't in config.json`);
  if (acct.source !== 'manual') throw new Error(`Account ${account} is scraped, not imported`);

  const records = parseCsv(await fs.readFile(file, 'utf8'));
  const rows = wiseRows(records, account);
  if (!rows.length) throw new Error('No transactions in that file');
  const currencies = new Set(rows.map((r) => r.currency));
  if (currencies.size > 1) throw new Error(`Mixed currencies: ${[...currencies].join(', ')}`);
  const [currency] = currencies;

  const dates = rows.map((r) => r.date).sort();
  const rateOn = await cadRates(currency!, dates[0]!, dates.at(-1)!);
  const incoming = rows.map(({ currency, originalCents, wiseRateToCad, ...row }) => {
    const rate = wiseRateToCad ?? rateOn(row.date);
    return {
      ...row,
      amountCents: Math.round(originalCents * rate),
      ...(currency === 'CAD' ? {} : { original: { amountCents: originalCents, currency, rate } }),
    };
  });

  const release = await acquireLock();
  try {
    const categorize = createCategorizer(await loadRules());
    const { merged, added } = mergeTransactions(
      await loadTransactions(),
      incoming,
      categorize,
      new Date().toISOString(),
    );
    if (added.length) {
      await backupTransactions();
      await writeJsonAtomic(FILES.transactions, merged);
    }
    console.log(`✓ ${acct.name}: ${rows.length} rows in file, ${added.length} new`);

    // Keep the newest closing balance (an older statement mustn't overwrite it).
    const closing = latestBalance(records);
    const state = await loadState();
    const stored = state.balances?.[account];
    if (closing && (!stored || closing.at > stored.asOf)) {
      const rate = rateOn(closing.at.slice(0, 10));
      state.balances = {
        ...state.balances,
        [account]: {
          cents: Math.round(closing.cents * rate),
          ...(closing.currency === 'CAD'
            ? {}
            : { original: { amountCents: closing.cents, currency: closing.currency, rate } }),
          asOf: closing.at,
        },
      };
      await writeJsonAtomic(FILES.state, state);
      console.log(
        `  Balance: ${(closing.cents / 100).toFixed(2)} ${closing.currency} as of ${closing.at}`,
      );
    }
    for (const t of added) {
      const o = t.original;
      const orig = o ? `${(o.amountCents / 100).toFixed(2)} ${o.currency} @ ${o.rate} → ` : '';
      console.log(`  ${t.date}  ${orig}${(t.amountCents / 100).toFixed(2)} CAD  ${t.category}`);
    }
  } finally {
    await release();
  }
}

main().catch((err) => {
  console.error('✗', err instanceof Error ? err.message : err);
  process.exit(1);
});
