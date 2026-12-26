export type AccountType = 'debit' | 'credit';

/** A row as produced by a scraper adapter, before ID assignment and categorization. */
export type RawTransaction = {
  accountId: string; // last 4 digits only
  date: string; // ISO "YYYY-MM-DD" (posted date)
  description: string;
  descriptionExtra?: string;
  amountCents: number; // negative = money out, positive = money in (CAD)
  rbcId?: string; // RBC's own transaction id, when the JSON source exposes one
  source: 'json' | 'html';
};

export type Transaction = {
  id: string; // "rbc:<id>" or sha256 hash
  accountId: string;
  date: string;
  description: string;
  descriptionExtra?: string;
  amountCents: number;
  category: string; // computed by rules
  categoryOverride?: string; // manual; wins over category, untouched by recategorize
  note?: string; // user's explanation when the description isn't clear; never matched by rules
  source: 'json' | 'html';
  scrapedAt: string; // ISO timestamp of first insertion
};

export type Category = {
  name: string;
  color: string; // "#rrggbb"
  excludeFromSpending: boolean;
  match: string[]; // substring keywords, or "/regex/" (always case-insensitive)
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
};

export type Config = {
  accounts: Record<string, AccountConfig>; // keyed by last 4 digits
};

export type State = {
  accounts: Record<string, { lastRunAt: string }>;
  lastSuccessfulSync?: string;
};
