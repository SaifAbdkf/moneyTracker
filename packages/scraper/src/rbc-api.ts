import type { BrowserContext, Page } from 'playwright';
import type { AccountType } from '@moneytracker/shared';
import { RBC } from './selectors.ts';

export type RbcAccount = {
  rbcAccountId: string; // e.g. "C001", stable across sessions
  last4: string;
  type: AccountType;
  token: string; // encryptedAccountNumber, changes every session
  balanceCents: number | null; // currentBalance; for credit cards, the amount owed
  currency: string;
};

/** Subset of RBC's transaction row that we rely on. */
export type RbcRow = {
  bookingDate: string;
  amount: number; // always positive
  creditDebitIndicator: 'DEBIT' | 'CREDIT';
  description: string[] | null;
  merchantName: string | null;
  transactionOffsetKey: string | null;
  transactionId: string | null;
  isIntradayTransaction: boolean;
};

type SearchResponse = {
  transactionList: RbcRow[] | null;
  totalMatches: number | null;
  hasError: boolean;
  errorDescription: string | null;
};

type SummaryAccount = {
  accountId: string;
  accountNumber: string;
  encryptedAccountNumber: string;
  currentBalance?: number | null;
  balanceNotAvailable?: boolean;
  accountCurrency?: { currencyCode?: string } | null;
};
type SummaryResponse = {
  depositAccounts?: { accounts: SummaryAccount[] };
  creditCards?: { accounts: SummaryAccount[] };
};

const PAGE_DELAY_MS = 750; // keep traffic human-paced

export class RbcApiError extends Error {}

/** Calls RBC's internal JSON API from inside the logged-in page, so cookies apply as-is. */
export class RbcApi {
  private xsrf: string | null = null;

  constructor(
    private page: Page,
    private context: BrowserContext,
  ) {}

  /** Angular's XSRF token: from its cookie, else from a request the page itself sends. */
  private async xsrfToken(): Promise<string> {
    if (this.xsrf) return this.xsrf;
    const cookies = await this.context.cookies(RBC.api.base);
    const cookie =
      cookies.find((c) => c.name === 'XSRF-TOKEN') ?? cookies.find((c) => /xsrf/i.test(c.name));
    if (cookie) return (this.xsrf = cookie.value);

    const request = await this.page
      .waitForRequest((r) => !!r.headers()[RBC.api.xsrfHeader], { timeout: 15_000 })
      .catch(() => null);
    const header = request?.headers()[RBC.api.xsrfHeader];
    if (!header) throw new RbcApiError('Could not find the XSRF token (cookie or request header)');
    return (this.xsrf = header);
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const url = new URL(RBC.api.base + path);
    url.searchParams.set('timestamp', String(Date.now()));
    const token = method === 'POST' ? await this.xsrfToken() : null;

    const res = await this.page.evaluate(
      async ({ url, method, body, token, header }) => {
        const headers: Record<string, string> = { accept: 'application/json' };
        if (body !== undefined) headers['content-type'] = 'application/json';
        if (token) headers[header] = token;
        const r = await fetch(url, {
          method,
          headers,
          credentials: 'include',
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: r.status, text: await r.text() };
      },
      { url: url.toString(), method, body, token, header: RBC.api.xsrfHeader },
    );

    if (res.status !== 200) throw new RbcApiError(`${method} ${path} → HTTP ${res.status}`);
    try {
      return JSON.parse(res.text) as T;
    } catch {
      throw new RbcApiError(`${method} ${path} → response is not JSON`);
    }
  }

  async accounts(): Promise<RbcAccount[]> {
    const summary = await this.call<SummaryResponse>('GET', RBC.api.accountSummary);
    const map = (accounts: SummaryAccount[] | undefined, type: AccountType) =>
      (accounts ?? []).map((a) => ({
        rbcAccountId: a.accountId,
        last4: a.accountNumber.replace(/\D/g, '').slice(-4),
        type,
        token: a.encryptedAccountNumber,
        balanceCents:
          typeof a.currentBalance === 'number' && !a.balanceNotAvailable
            ? Math.round(a.currentBalance * 100)
            : null,
        currency: a.accountCurrency?.currencyCode ?? 'CAD',
      }));
    const all = [
      ...map(summary.depositAccounts?.accounts, 'debit'),
      ...map(summary.creditCards?.accounts, 'credit'),
    ];
    if (!all.length) throw new RbcApiError('accountListSummary returned no accounts');
    return all;
  }

  /** All posted rows between `from` and `to` (inclusive, "YYYY-MM-DD"), following offsetKey paging. */
  async transactions(account: RbcAccount, from: string, to: string): Promise<RbcRow[]> {
    const path = RBC.api.search[account.type](encodeURIComponent(account.token));
    const limit = RBC.api.pageSize;
    const rows: RbcRow[] = [];
    let offsetKey: string | undefined;

    for (let page = 0; page < 100; page++) {
      const res = await this.call<SearchResponse>('POST', path, {
        transactionFromDate: from,
        transactionToDate: to,
        limit,
        ...(offsetKey ? { offsetKey } : {}),
      });
      if (res.hasError) {
        throw new RbcApiError(`Search failed: ${res.errorDescription ?? 'unknown error'}`);
      }
      const list = res.transactionList ?? [];
      rows.push(...list);

      const last = list.at(-1);
      if (list.length < limit || !last?.transactionOffsetKey) break;
      if (res.totalMatches != null && rows.length >= res.totalMatches) break;
      offsetKey = last.transactionOffsetKey;
      await this.page.waitForTimeout(PAGE_DELAY_MS);
    }
    return rows;
  }
}
