// Every RBC-specific URL and selector lives here, so a UI change on RBC's side is a one-file fix.
// Login selectors are loose (several candidates each); the API section was pinned down by phase 1 exploration.

export const RBC = {
  signInUrl:
    'https://secure.royalbank.com/statics/login-service-ui/index#/full/signin?LANGUAGE=ENGLISH',

  cookies: {
    accept: ['#onetrust-accept-btn-handler'],
    acceptText: /^(accept all( cookies)?|accepter tous( les (témoins|cookies))?)$/i,
  },

  login: {
    urlPattern: /login-service-ui|signin/i,
    username: [
      'input#userName',
      'input[name="userName"]',
      'input[autocomplete="username"]',
      'input[type="text"]:visible',
    ],
    password: ['input#password', 'input[name="password"]', 'input[type="password"]'],
    next: /^(next|continue)$/i,
    submit: /^(sign in|log in|next|continue)$/i,
  },

  /** Signals that we're past login and 2FA, on the accounts overview. */
  summary: {
    url: /\/(summary|accounts?-summary)/i,
    text: /bank accounts|credit cards|my accounts/i,
  },

  /**
   * RBC's internal JSON API, called from inside the logged-in page (same cookies) with the
   * x-xsrf-token header. Account tokens are re-encrypted every session, so they're read from
   * accountListSummary on each run and matched to config.json by RBC accountId (e.g. "C001").
   */
  api: {
    base: 'https://www1.royalbank.com/sgw5/digital',
    accountSummary: '/product-summary-presentation-service-v3/v3/accountListSummary',
    // POST { transactionFromDate, transactionToDate, limit, offsetKey? } → { transactionList, totalMatches }
    // Paging: next request's offsetKey = last row's transactionOffsetKey, until a page has < limit rows.
    search: {
      debit: (token: string) =>
        `/transaction-presentation-service-v3-dbb/v3/search/pda/account/${token}`,
      credit: (token: string) =>
        `/transaction-presentation-service-v3-dbb/v3/search/cc/posted/account/${token}`,
    },
    pageSize: 50,
    xsrfHeader: 'x-xsrf-token', // value copied from the page's own outgoing API requests
  },
};
