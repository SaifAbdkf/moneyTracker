import fs from 'node:fs/promises';
import path from 'node:path';
import type { BalanceItem, Config, Rules, State, Transaction } from './types.ts';

// Node-only (uses node:fs); imported via "@moneytracker/shared/store" so the web bundle never pulls it in.

// MONEYTRACKER_ROOT lets tests point everything at a temp directory.
export const ROOT = process.env.MONEYTRACKER_ROOT ?? path.resolve(import.meta.dirname, '../../..');
export const DATA_DIR = path.join(ROOT, 'data');

export const FILES = {
  transactions: path.join(DATA_DIR, 'transactions.json'),
  state: path.join(DATA_DIR, 'state.json'),
  balanceItems: path.join(DATA_DIR, 'balance-items.json'),
  lock: path.join(DATA_DIR, '.scrape.lock'),
  backups: path.join(DATA_DIR, 'backups'),
  rules: path.join(ROOT, 'rules.json'),
  config: path.join(ROOT, 'config.json'),
};

const MAX_BACKUPS = 20;

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw err;
  }
}

/** Writes via temp file + rename so a crash never leaves a half-written file. */
export async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n');
  await fs.rename(tmp, file);
}

export const loadTransactions = () => readJson<Transaction[]>(FILES.transactions, []);
export const loadState = () => readJson<State>(FILES.state, { accounts: {} });
export const loadRules = () => readJson<Rules>(FILES.rules, { categories: [] });
export const loadConfig = () => readJson<Config>(FILES.config, { accounts: {} });
export const loadBalanceItems = () => readJson<BalanceItem[]>(FILES.balanceItems, []);

/** Copies the current transactions file into data/backups/, keeping the newest MAX_BACKUPS. */
export async function backupTransactions(): Promise<void> {
  try {
    await fs.access(FILES.transactions);
  } catch {
    return; // nothing to back up yet
  }
  await fs.mkdir(FILES.backups, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.copyFile(FILES.transactions, path.join(FILES.backups, `transactions-${stamp}.json`));
  const old = (await fs.readdir(FILES.backups)).sort().slice(0, -MAX_BACKUPS);
  await Promise.all(old.map((f) => fs.rm(path.join(FILES.backups, f))));
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** True if a scrape (from any process) currently holds the lock. */
export async function isLockHeld(): Promise<boolean> {
  try {
    return pidAlive(Number(await fs.readFile(FILES.lock, 'utf8')));
  } catch {
    return false;
  }
}

/** Exclusive lock so CLI and "Sync now" can't scrape at the same time. Stale locks are reclaimed. */
export async function acquireLock(): Promise<() => Promise<void>> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.writeFile(FILES.lock, String(process.pid), { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    const pid = Number(await fs.readFile(FILES.lock, 'utf8'));
    if (pidAlive(pid)) {
      throw new Error(`Another scrape is already running (pid ${pid})`, { cause: err });
    }
    await fs.writeFile(FILES.lock, String(process.pid));
  }
  return () => fs.rm(FILES.lock, { force: true });
}
