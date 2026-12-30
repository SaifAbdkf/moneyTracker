export type AccountType = 'debit' | 'credit';

/** A row as produced by a scraper adapter, before ID assignment and categorization. */
export type RawTransaction = {
  accountId: string; // last 4 digits only
  date: string; // ISO "YYYY-MM-DD" (posted date)
  description: string;
  descriptionExtra?: string;
  amountCents: number; // negative = money out, positive = money in (CAD)
  rbcId?: string; // RBC's own transaction id, when the JSON source exposes one
  original?: OriginalAmount; // set when the account isn't in CAD
  source: TransactionSource;
};

export type TransactionSource = 'json' | 'html' | 'csv' | 'pdf';

/** The amount in the account's own currency; `amountCents` holds the CAD equivalent. */
export type OriginalAmount = {
  amountCents: number;
  currency: string; // ISO code, e.g. "EUR"
  rate: number; // CAD per 1 unit of `currency`
};

export type Transaction = {
  id: string; // "rbc:<id>" or sha256 hash
  accountId: string;
  date: string;
  description: string;
  descriptionExtra?: string;
  amountCents: number; // CAD
  original?: OriginalAmount;
  category: string; // computed by rules
  categoryOverride?: string; // manual; wins over category, untouched by recategorize
  note?: string; // user's explanation when the description isn't clear; never matched by rules
  linkedTo?: string[]; // for "pay back" rows: ids of the expenses this money reimburses
  source: TransactionSource;
  scrapedAt: string; // ISO timestamp of first insertion
};

export type Category = {
  name: string;
  color: string; // "#rrggbb"
  excludeFromSpending: boolean;
  match: string[]; // substring keywords, or "/regex/" (always case-insensitive)
  budget?: Budget;
};

/** A monthly spending limit. With rollover, each month's leftover (or overspend) carries forward. */
export type Budget = {
  monthlyCents: number; // positive, CAD
  rollover: boolean;
  since: string; // "YYYY-MM": first month counted toward rollover
};

/** Order of `categories` is match priority: first match wins. */
export type Rules = {
  categories: Category[];
};

export type AccountConfig = {
  name: string;
  type: AccountType;
  rbcAccountId: string; // RBC's stable per-account id from accountListSummary, e.g. "C001"
  enabled: boolean;
  source?: 'rbc' | 'manual'; // manual = imported from files, never scraped (default rbc)
};

export type Config = {
  accounts: Record<string, AccountConfig>; // keyed by last 4 digits
  scrapingEnabled?: boolean; // RBC "Sync now" scraping; default on. Off = statements only
};

export const scrapingEnabled = (config: Config) => config.scrapingEnabled !== false;

/** An account's balance at a point in time, in CAD. Credit cards store the amount owed (positive). */
export type AccountBalance = {
  cents: number;
  original?: OriginalAmount; // for non-CAD accounts
  asOf: string; // ISO timestamp
};

export type State = {
  accounts: Record<string, { lastRunAt: string }>;
  lastSuccessfulSync?: string;
  balances?: Record<string, AccountBalance>; // keyed like Config.accounts
};

/** A hand-entered amount: money someone owes you, or money you owe. */
export type BalanceItem = {
  id: string;
  kind: 'owedToMe' | 'iOwe';
  name: string;
  cents: number; // positive, CAD
};
