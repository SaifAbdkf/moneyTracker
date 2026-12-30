import type { AccountBalance, BalanceItem, Config, Rules, Transaction } from '@moneytracker/shared';

export type Status = {
  lastSuccessfulSync: string | null;
  scraping: boolean;
  dataRoot: string | null; // non-null when not using the real data folder
};
export type Balances = { accounts: Record<string, AccountBalance>; items: BalanceItem[] };
export type ParserInfo = { id: string; label: string; accept: string; needsAccount: boolean };
export type ImportResult = {
  accountId: string;
  accountName: string;
  newAccount: boolean;
  period?: { from: string; to: string };
  rows: number;
  added: number;
  alreadyImported: number;
  duplicates: number;
  closingBalance?: AccountBalance;
  sample: Transaction[];
};

async function request<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: init?.body === undefined ? undefined : { 'content-type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.errors?.join('\n') ?? data.error ?? `HTTP ${res.status}`;
    throw Object.assign(new Error(message), { status: res.status });
  }
  return data as T;
}

export const api = {
  transactions: () => request<Transaction[]>('/api/transactions'),
  patchTransaction: (
    id: string,
    patch: { categoryOverride?: string | null; note?: string | null; linkedTo?: string[] | null },
  ) =>
    request<Transaction>(`/api/transactions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: patch,
    }),
  rules: () => request<Rules>('/api/rules'),
  config: () => request<Config>('/api/config'),
  status: () => request<Status>('/api/status'),
  balances: () => request<Balances>('/api/balances'),
  saveBalanceItems: (items: BalanceItem[]) =>
    request<BalanceItem[]>('/api/balances/items', { method: 'PUT', body: items }),
  saveRules: (rules: Rules, renames: Record<string, string> = {}) =>
    request<{ changed: number; renamedOverrides: number; clearedOverrides: number }>('/api/rules', {
      method: 'PUT',
      body: { rules, renames },
    }),
  saveConfig: (config: Config) => request<Config>('/api/config', { method: 'PUT', body: config }),
  startScrape: () => request<{ startedAt: string }>('/api/scrape', { method: 'POST' }),
  parsers: () => request<ParserInfo[]>('/api/import/parsers'),
  importStatement: (body: { parser: string; data: string; account?: string; dryRun?: boolean }) =>
    request<ImportResult>('/api/import', { method: 'POST', body }),
};
