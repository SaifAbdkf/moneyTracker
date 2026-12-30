import type { AccountBalance, AccountType, RawTransaction } from '@moneytracker/shared';

/** What a parser reads out of one statement file, before ids, dedupe and categorization. */
export type ParsedStatement = {
  accountId?: string; // last 4 digits, when the file says which account it is
  accountType?: AccountType;
  accountName?: string; // name for the account if it's new, e.g. "BoursoBank"
  rows: (RawTransaction & { id?: string })[]; // id only when the source has stable ids
  closingBalance?: AccountBalance;
  period?: { from: string; to: string }; // ISO dates
};

/** One bank/file format. Add a parser to PARSERS in ./parsers/index.ts to offer it in the UI. */
export type Parser = {
  id: string;
  label: string; // shown in the dropdown, e.g. "RBC – PDF statement"
  accept: string; // file input accept, e.g. ".pdf"
  needsAccount: boolean; // true when the file doesn't name the account
  parse(data: Uint8Array, ctx: { accountId?: string }): Promise<ParsedStatement>;
};
