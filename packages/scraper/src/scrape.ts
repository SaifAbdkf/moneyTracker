// npm run scrape [-- --from YYYY-MM-DD]
// Signs in, pulls posted transactions for every enabled account, and merges them into
// data/transactions.json. On failure, a redacted page snapshot goes to data/debug/scrape-<ts>/.
import path from 'node:path';
import {
  createCategorizer,
  mergeTransactions,
  scrapingEnabled,
  type Config,
  type RawTransaction,
  type State,
} from '@moneytracker/shared';
import { assignIds } from '@moneytracker/shared/id';
import type { BrowserContext } from 'playwright';
import { snapshot } from './debug.ts';
import { launchBrowser, login } from './login.ts';
import { normalizeRow } from './normalize.ts';
import { DEBUG_DIR } from './paths.ts';
import { RbcApi, type RbcAccount } from './rbc-api.ts';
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

const OVERLAP_DAYS = 10;
const FIRST_RUN_MONTHS = 2;

const localDate = (d: Date) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

function shiftDate(isoDate: string, { days = 0, months = 0 }): string {
  const d = new Date(`${isoDate}T12:00:00`);
  d.setMonth(d.getMonth() + months);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

function parseFromArg(argv: string[]): string | undefined {
  const i = argv.indexOf('--from');
  if (i === -1) return undefined;
  const value = argv[i + 1];
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('--from expects YYYY-MM-DD');
  return value;
}

function startDate(last4: string, state: State, today: string, override?: string): string {
  if (override) return override;
  const lastRunAt = state.accounts[last4]?.lastRunAt;
  if (!lastRunAt) return shiftDate(today, { months: -FIRST_RUN_MONTHS });
  return shiftDate(localDate(new Date(lastRunAt)), { days: -OVERLAP_DAYS });
}

/** Adds accounts RBC lists that config.json doesn't know yet (disabled by default). */
function syncConfig(config: Config, accounts: RbcAccount[]): boolean {
  let changed = false;
  for (const a of accounts) {
    if (config.accounts[a.last4]) continue;
    config.accounts[a.last4] = {
      name: `${a.type === 'credit' ? 'Credit card' : 'Account'} ${a.last4}`,
      type: a.type,
      rbcAccountId: a.rbcAccountId,
      enabled: false,
    };
    console.log(`+ New account ${a.rbcAccountId} ••${a.last4} added to config.json (disabled)`);
    changed = true;
  }
  return changed;
}

async function main() {
  const fromOverride = parseFromArg(process.argv.slice(2));
  if (!scrapingEnabled(await loadConfig())) {
    throw new Error('Scraping is turned off in Settings (config.json "scrapingEnabled": false)');
  }
  const release = await acquireLock();
  const runStamp = new Date().toISOString().replace(/[:.]/g, '-');
  let context: BrowserContext | undefined;

  try {
    const [config, rules, state] = await Promise.all([loadConfig(), loadRules(), loadState()]);
    const categorize = createCategorizer(rules);
    const today = localDate(new Date());

    const browser = await launchBrowser();
    context = browser.context;
    const { page } = browser;

    const incoming: (RawTransaction & { id: string })[] = [];
    const fetched: Record<string, { from: string; rows: number; skipped: number }> = {};
    const balances: NonNullable<State['balances']> = {};

    try {
      await login(page);
      const api = new RbcApi(page, context);
      const accounts = await api.accounts();
      if (syncConfig(config, accounts)) await writeJsonAtomic(FILES.config, config);

      for (const [last4, acct] of Object.entries(config.accounts)) {
        if (!acct.enabled || acct.source === 'manual') continue;
        const rbc = accounts.find((a) => a.rbcAccountId === acct.rbcAccountId);
        if (!rbc) {
          console.warn(`⚠ ${acct.name} (${acct.rbcAccountId}) not found on RBC — skipping`);
          continue;
        }
        if (rbc.last4 !== last4) {
          console.warn(`⚠ ${acct.rbcAccountId} is ••${rbc.last4} on RBC but ••${last4} in config`);
        }
        if (rbc.balanceCents !== null && rbc.currency === 'CAD') {
          balances[last4] = { cents: rbc.balanceCents, asOf: new Date().toISOString() };
        }
        const from = startDate(last4, state, today, fromOverride);
        console.log(`→ ${acct.name}: fetching ${from} → ${today}…`);
        const rows = await api.transactions(rbc, from, today);
        const normalized = rows
          .map((r) => normalizeRow(r, last4, rbc.type))
          .filter((r) => r !== null);
        incoming.push(...assignIds(normalized));
        fetched[last4] = {
          from,
          rows: normalized.length,
          skipped: rows.length - normalized.length,
        };
      }
    } catch (err) {
      const dir = path.join(DEBUG_DIR, `scrape-${runStamp}`);
      await snapshot(page, dir, 'failure').catch(() => {});
      console.error(`  Debug snapshot: ${dir}`);
      throw err;
    }

    const now = new Date().toISOString();
    // Read as late as possible so overrides made in the UI during the scrape aren't lost.
    const existing = await loadTransactions();
    const { merged, added } = mergeTransactions(existing, incoming, categorize, now);
    if (added.length) {
      await backupTransactions();
      await writeJsonAtomic(FILES.transactions, merged);
    }
    for (const last4 of Object.keys(fetched)) state.accounts[last4] = { lastRunAt: now };
    state.lastSuccessfulSync = now;
    state.balances = { ...state.balances, ...balances };
    await writeJsonAtomic(FILES.state, state);

    console.log('\n✓ Sync complete');
    for (const [last4, f] of Object.entries(fetched)) {
      const name = config.accounts[last4]?.name ?? last4;
      const newHere = added.filter((t) => t.accountId === last4).length;
      console.log(
        `  ${name}: ${f.rows} posted since ${f.from}, ${newHere} new` +
          (f.skipped ? ` (${f.skipped} pending skipped)` : ''),
      );
    }
    const uncategorized = added.filter((t) => t.category === 'Uncategorized').length;
    if (uncategorized) console.log(`  ${uncategorized} new transaction(s) are Uncategorized`);
  } finally {
    await context?.close().catch(() => {});
    await release();
  }
}

main().catch((err) => {
  console.error('✗ Scrape failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
