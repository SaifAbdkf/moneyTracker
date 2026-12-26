# moneyTracker — Plan

> Local personal-finance tool: scrape RBC chequing + Visa transactions, auto-categorize them with editable rules, and review spending in a local React dashboard.

---

## 1. Problem / Situation

- Spending is spread across two RBC accounts (chequing/debit and Visa/credit) and there is no easy weekly view of _where_ the money goes.
- RBC's own UI shows raw transaction lists, no meaningful categorization, and no cross-account view.
- RBC's "Download transactions" export **does not list the credit card account**, so a download-based approach cannot cover everything.
- Goal: every **Sunday night**, run one command, approve a push notification on the phone, and get an up-to-date categorized view of the week's spending.
- First run must backfill the **last 2 months**.

---

## 2. Project Overview — How It Solves the Problem

A local-only TypeScript monorepo with four parts:

| Part                                         | Role                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Scraper** (Playwright, headed)             | Logs into RBC with credentials from `.env`, waits for the phone push approval, visits each account page, collects **posted** transactions via **captured JSON responses (preferred) or HTML table parsing (fallback)**, normalizes, de-duplicates, categorizes, and merges into `data/transactions.json`. |
| **Shared**                                   | `Transaction` / `Rules` types and the `categorize()` function used by scraper and server.                                                                                                                                                                                                                 |
| **Server** (Express, localhost)              | Serves transactions, rules, and config; accepts category overrides and rule edits (auto-recategorizes); can trigger a scrape ("Sync now").                                                                                                                                                                |
| **Web** (Vite + React + Recharts, dark mode) | Transactions table on the left, charts on the right, global filters (date range, account, category), plus a Settings page to manage categories/rules/accounts.                                                                                                                                            |

**Weekly workflow:** `npm run dev` → open dashboard → click **Sync now** (or `npm run scrape`) → approve phone push → dashboard shows this week's spending by default.

### Agreed decisions

| #   | Topic              | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q1  | Login / 2FA        | Headed Playwright with a **persistent profile** (`.browser-profile/`). Auto-fill `RBC_USERNAME`/`RBC_PASSWORD` from `.env`. Wait (~2 min) for the user to **accept the phone push**; success = accounts summary page detected. Any unexpected screen → pause for manual completion.                                                                                                                                                                                                              |
| Q2  | Extraction         | **Scraping via RBC's internal JSON API, called from inside the logged-in page** (same cookies + `x-xsrf-token`). Phase 1 confirmed clean JSON for both chequing and Visa with date-range + paging support. Fallback if the API changes: drive the UI and intercept the same responses.                                                                                                                                                                                                           |
| Q3  | Storage / dedup    | Single `data/transactions.json` array. Stable ID: chequing → `rbc:<transactionOffsetKey>` (verified stable across sessions); Visa → hash `sha256(account, date, amount, desc lines, occurrenceIndex)` until `transactionId` stability is verified. RBC's `id` UUID is **regenerated per response — never use it**. Each run fetches from `lastRunAt − 10 days` (first run: 2026-11-01). `data/state.json` tracks per-account last run.                                                           |
| Q4  | Categorization     | Ordered rules, first match wins, case-insensitive substring or `/regex/`. `category` stored on each txn; `categoryOverride` wins and is never touched by recategorize. Fallback `Uncategorized`. `Transfer` and `Income` excluded from spending. Starter rules for Quebec/Canadian merchants.                                                                                                                                                                                                    |
| Q5  | Stack              | TypeScript everywhere, npm workspaces (`shared`, `scraper`, `server`, `web`). Express API on localhost.                                                                                                                                                                                                                                                                                                                                                                                          |
| Q6  | Web UI             | Dark mode default. Global filters: **date range, account (multi), category (multi)**. Table: sort, search, inline category override, highlight Uncategorized, "create rule from this". Charts: summary tiles, spending by category (bar), weekly spending stacked by category, top merchants. Click chart → filters table. **Settings page** to add/edit/delete/reorder categories, colors, keywords, exclude flag, with live "matches N transactions" preview. Saving rules auto-recategorizes. |
| Q7  | Ops                | Manual trigger: CLI or **Sync now** button; UI shows "Last synced X days ago". Selectors centralized in `selectors.ts`. On failure: screenshot + HTML to `data/debug/`. Atomic writes + backup to `data/backups/`. `data/` and `.browser-profile/` gitignored, local only.                                                                                                                                                                                                                       |
| Q8  | Accounts / amounts | Only **C001 (Chequing ••8315)** and **V003 (Visa ••8943)** enabled; S001 and V001 listed in `config.json` with `enabled: false`. Accounts matched by RBC `accountId` (tokens change per session). Sign: RBC `amount` is always positive → `DEBIT` = negative, `CREDIT` = positive. CAD only in v1. **Posted only**: Visa uses `cc/posted` (skip `cc/authorized`); chequing drops `isIntradayTransaction: true`.                                                                                  |

---

## 3. Potential Problems / Concerns

| #   | Problem                                                                          | Impact                                     | Mitigation                                                                                                                                                                          |
| --- | -------------------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | **Bot detection** blocks automated login                                         | Can't sign in                              | Headed Chromium, persistent profile, human-like pacing, real user does the 2FA. Fallback: user completes login manually, script resumes once accounts page is detected.             |
| P2  | **2FA push** not approved in time                                                | Run fails                                  | Wait up to ~2 min with clear terminal/UI message; on timeout exit cleanly without touching data. "Remember this device" in the persistent profile reduces push frequency.           |
| P3  | **RBC changes page layout**                                                      | HTML parsing breaks                        | All selectors in `selectors.ts`; prefer JSON capture (less volatile); on failure dump screenshot + HTML to `data/debug/` and report the failing step.                               |
| P4  | **Internal JSON API changes / not present**                                      | JSON path breaks                           | Adapter falls back to HTML parsing automatically; log which path was used.                                                                                                          |
| P5  | **Pagination / "load more"** on transaction lists                                | Missing older txns (esp. 2-month backfill) | Loop "load more"/scroll until oldest visible date < `from`, with a max-iterations guard.                                                                                            |
| P6  | **Duplicate transactions** across overlapping weekly runs                        | Double-counted spending                    | Stable IDs + 10-day overlap + insert-only-if-new merge.                                                                                                                             |
| P7  | **Identical legit transactions** same day (2 × same coffee)                      | Collapsed into one                         | Occurrence index in hash (deterministic given RBC's stable ordering); prefer RBC IDs when JSON provides them.                                                                       |
| P8  | **Pending → posted changes** (amount/description shift)                          | Duplicates / wrong amounts                 | Scrape **posted only**; 10-day overlap catches items that post after a run.                                                                                                         |
| P9  | **Credit card payments** appear on both accounts                                 | Spending double-counted                    | `Transfer` category (`excludeFromSpending: true`) with matching rules; Income likewise excluded.                                                                                    |
| P10 | **Sign conventions** differ between debit and credit pages                       | Wrong totals                               | Normalize in each adapter to negative = out; unit tests with sample rows per account type.                                                                                          |
| P11 | **Date/amount parsing** from HTML text (`-$1,234.56`, `Dec 21, 2026`, FR locale) | Wrong values                               | Dedicated parsers with tests; store ISO dates (`YYYY-MM-DD`) and integer cents.                                                                                                     |
| P12 | **Data corruption** on crash mid-write                                           | Lost history                               | Write to temp file + atomic rename; backup previous file each run.                                                                                                                  |
| P13 | **Sensitive data on disk** (transactions, session cookie in profile)             | Privacy risk                               | Gitignore `data/`, `.browser-profile/`, `.env`; local only, rely on FileVault; don't put the folder in iCloud/Dropbox; store only last 4 of account numbers; never log credentials. |
| P14 | **Rule edits** silently change history                                           | Confusion                                  | Auto-recategorize respects overrides; rename propagates to overrides; delete warns about affected overrides; live match preview.                                                    |
| P15 | **Concurrent scrape** (CLI + Sync now at once)                                   | Race on JSON file                          | Lock file `data/.scrape.lock`; server rejects `POST /api/scrape` with 409 while running.                                                                                            |

---

## 4. Architecture

### 4.1 Component overview

```mermaid
flowchart LR
    subgraph Local Machine
        ENV[.env<br/>RBC creds]
        PROFILE[.browser-profile/]
        subgraph scraper [packages/scraper]
            LOGIN[login.ts]
            ADAPT[adapters<br/>chequing / visa<br/>JSON → HTML fallback]
            NORM[normalize + id]
            MERGE[merge + atomic write]
        end
        SHARED[packages/shared<br/>types + categorize]
        DATA[(data/<br/>transactions.json<br/>state.json)]
        CONF[(rules.json<br/>config.json)]
        SERVER[packages/server<br/>Express :3001]
        WEB[packages/web<br/>React :5173]
    end
    RBC[(RBC Online Banking)]
    PHONE[[Phone push approval]]

    ENV --> LOGIN
    PROFILE <--> LOGIN
    LOGIN <--> RBC
    RBC -. push .-> PHONE
    LOGIN --> ADAPT --> NORM --> MERGE --> DATA
    SHARED --> NORM
    CONF --> MERGE
    SERVER <--> DATA
    SERVER <--> CONF
    SERVER -- spawn --> scraper
    WEB <--> SERVER
```

### 4.2 Scrape run sequence

```mermaid
sequenceDiagram
    participant U as User
    participant S as Scraper
    participant B as Chromium (headed)
    participant R as RBC
    participant P as Phone
    U->>S: npm run scrape / Sync now
    S->>S: acquire lock, read state.json
    S->>B: launch persistent profile
    B->>R: open sign-in
    S->>B: fill creds from .env, submit
    R-->>P: push notification
    U->>P: accept
    S->>B: wait for accounts summary (≤ 2 min)
    S->>B: read x-xsrf-token from page's own requests
    S->>R: GET accountListSummary → session tokens for C001, V003
    loop each enabled account
        loop until page has < 50 rows
            S->>R: POST search/{pda|cc/posted}/account/{token} {from, to, limit: 50, offsetKey?}
            R-->>S: transactionList (JSON)
        end
        S->>S: drop pending, normalize sign, compute id
    end
    S->>S: categorize, merge new ids, backup, atomic write
    S->>S: update state.json, release lock
    S-->>U: summary (N new txns per account)
```

### 4.2b RBC API (phase 1 findings)

All calls run via `page.evaluate(fetch)` inside the logged-in page, base `https://www1.royalbank.com/sgw5/digital`.

| Purpose          | Method | Path                                                                           | Notes                                                                                                                                                               |
| ---------------- | ------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts         | GET    | `/product-summary-presentation-service-v3/v3/accountListSummary`               | `depositAccounts.accounts[]`, `creditCards.accounts[]` with `accountId` (C001/V003, stable), `accountNumber` (masked), `encryptedAccountNumber` (per-session token) |
| Chequing txns    | POST   | `/transaction-presentation-service-v3-dbb/v3/search/pda/account/{token}`       | body `{transactionFromDate, transactionToDate, limit: 50, offsetKey?}`                                                                                              |
| Visa posted txns | POST   | `/transaction-presentation-service-v3-dbb/v3/search/cc/posted/account/{token}` | same body                                                                                                                                                           |

Paging: the next request's `offsetKey` = last row's `transactionOffsetKey`; stop when a page returns `< limit` rows (`totalMatches` gives the total).

Row fields used: `bookingDate`, `amount` (positive), `creditDebitIndicator` (`DEBIT`/`CREDIT`), `description[]` (1–2 lines), `merchantName`, `merchantCity`, `transactionOffsetKey`, `transactionId`, `isIntradayTransaction`.

### 4.3 Repository layout

```
moneyTracker/
├── .env                     # RBC_USERNAME, RBC_PASSWORD (gitignored, never read by tooling output)
├── .gitignore               # .env, data/, .browser-profile/, node_modules
├── rules.json               # categories + keywords (editable via Settings)
├── config.json              # account nicknames
├── data/                    # gitignored
│   ├── transactions.json
│   ├── state.json
│   ├── backups/
│   └── debug/
├── .browser-profile/        # gitignored, persistent Chromium profile
└── packages/
    ├── shared/   src/{types.ts, categorize.ts, id.ts}
    ├── scraper/  src/{index.ts, login.ts, selectors.ts, adapters/{chequing.ts, visa.ts, common.ts},
    │                  normalize.ts, merge.ts, store.ts, recategorize.ts, explore.ts}
    ├── server/   src/{index.ts, routes/{transactions.ts, rules.ts, config.ts, scrape.ts}}
    └── web/      src/{App.tsx, pages/{Dashboard.tsx, Settings.tsx}, components/{Filters, TxTable,
                       SummaryTiles, CategoryBar, WeeklyStacked, TopMerchants}.tsx, api.ts}
```

### 4.4 Data schemas

**`data/transactions.json`** — `Transaction[]`

```ts
type Transaction = {
  id: string; // "rbc:<id>" or sha256 hash
  accountId: string; // last 4 digits, e.g. "1234"
  date: string; // ISO "YYYY-MM-DD" (posted date)
  description: string; // primary description
  descriptionExtra?: string; // secondary line if any
  amountCents: number; // negative = money out, positive = money in (CAD)
  category: string; // computed by rules
  categoryOverride?: string; // manual; takes precedence, untouched by recategorize
  note?: string; // user's explanation; searchable, never matched by rules
  source: 'json' | 'html'; // which extraction path produced it
  scrapedAt: string; // ISO timestamp of first insertion
};
// effectiveCategory = categoryOverride ?? category
```

**`data/state.json`**

```json
{
  "accounts": {
    "1234": { "lastRunAt": "2026-12-20T21:04:00Z" },
    "5678": { "lastRunAt": "2026-12-20T21:04:00Z" }
  },
  "lastSuccessfulSync": "2026-12-20T21:04:00Z"
}
```

**`rules.json`** — order = match priority

```json
{
  "categories": [
    {
      "name": "Transfer",
      "color": "#64748b",
      "excludeFromSpending": true,
      "match": ["payment - thank you", "/rbc visa/"]
    },
    {
      "name": "Income",
      "color": "#22d3ee",
      "excludeFromSpending": true,
      "match": ["payroll", "/dépôt.*paie/"]
    },
    {
      "name": "Groceries",
      "color": "#4ade80",
      "excludeFromSpending": false,
      "match": ["metro", "maxi", "iga", "provigo", "super c"]
    },
    {
      "name": "Dining",
      "color": "#f97316",
      "excludeFromSpending": false,
      "match": ["tim hortons", "/^a&w/", "doordash", "uber eats"]
    },
    {
      "name": "Transport",
      "color": "#a78bfa",
      "excludeFromSpending": false,
      "match": ["stm", "bixi", "uber trip", "petro"]
    },
    {
      "name": "Utilities",
      "color": "#facc15",
      "excludeFromSpending": false,
      "match": ["hydro-quebec", "videotron", "fizz"]
    },
    { "name": "Alcohol", "color": "#f43f5e", "excludeFromSpending": false, "match": ["saq"] }
  ]
}
```

`Uncategorized` is implicit (fixed gray, not deletable).

**`config.json`**

```json
{
  "accounts": {
    "1234": { "name": "Chequing", "type": "debit" },
    "5678": { "name": "Visa", "type": "credit" }
  }
}
```

**Matching rule:** text = `(description + " " + descriptionExtra).toLowerCase()`; keyword → `includes`, `/…/` → case-insensitive RegExp; first category with any matching keyword wins.

### 4.5 API (Express, `127.0.0.1:3001`)

| Method | Path                    | Body / Query                                                                 | Description                                                                                                                                                            |
| ------ | ----------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/transactions`     | `?from&to&accounts&categories` (optional; UI filters client-side by default) | List transactions                                                                                                                                                      |
| PATCH  | `/api/transactions/:id` | `{ categoryOverride?: string \| null, note?: string \| null }`                                       | Set / clear manual override                                                                                                                                            |
| GET    | `/api/rules`            | —                                                                            | Current `rules.json`                                                                                                                                                   |
| PUT    | `/api/rules`            | `{ rules, renames?: { [old]: new } }`                                        | Validate, propagate renames to overrides, clear overrides of deleted categories, save, **recategorize all**; returns `{ changed, renamedOverrides, clearedOverrides }` |
| POST   | `/api/rules/preview`    | `{ keyword }`                                                                | `{ count, sample: Transaction[] }` for live match preview                                                                                                              |
| GET    | `/api/config`           | —                                                                            | Account nicknames                                                                                                                                                      |
| PUT    | `/api/config`           | config object                                                                | Save nicknames                                                                                                                                                         |
| GET    | `/api/status`           | —                                                                            | `{ lastSuccessfulSync, scraping: boolean }`                                                                                                                            |
| POST   | `/api/scrape`           | —                                                                            | Spawn scraper (no stdin: manual-login fallback waits for the browser); `202`, or `409` if any scrape holds the lock                                                    |
| GET    | `/api/scrape/events`    | SSE                                                                          | Stream progress lines (logging in, waiting for push, account X: N new…)                                                                                                |

### 4.6 Web UI layout

```
┌──────────────────────────────────────────────────────────────────────────┐
│ moneyTracker   [This week ▾] [Accounts ▾] [Categories ▾]  Last sync: 6d  │
│                                              [Sync now]   [⚙ Settings]   │
├───────────────────────────────────────┬──────────────────────────────────┤
│ 🔍 search                              │ Spent  Income  Net   Δ vs prev  │
│ Date   Description    Acct  Cat   Amt │──────────────────────────────────│
│ 12-21  METRO #123     Visa  Groc▾ -42 │ Spending by category (bar)       │
│ 12-20  SAQ 23045      Chq   Alc ▾ -28 │──────────────────────────────────│
│ 12-19  XYZ INC        Visa  ⚠Unc▾ -15 │ Weekly spending, stacked (8+ wks)│
│ …                                     │──────────────────────────────────│
│                                       │ Top merchants                    │
└───────────────────────────────────────┴──────────────────────────────────┘
```

- Dark theme by default. Category colors from `rules.json` used consistently across table chips and charts.
- Clicking a bar/segment sets the category filter.
- Spending figures exclude categories with `excludeFromSpending: true`.
- **Settings page:** categories list (drag to reorder, rename, color, exclude toggle, delete with override warning), keyword chips per category with live "matches N" preview, account nicknames.

---

## 5. Execution Plan

### Phase 0 — Scaffolding

- npm workspaces, TypeScript config, ESLint/Prettier, `.gitignore` (`.env`, `data/`, `.browser-profile/`), `git init`.
- `packages/shared`: `Transaction`, `Rules`, `Config` types; `categorize()`; `computeId()`; unit tests.
- Starter `rules.json` and empty `config.json`.

### Phase 1 — RBC exploration & login ✅ (done 2026-12-26)

- `login.ts`: headed persistent-profile launch, credential fill from `.env`, wait for push approval / accounts summary, manual-fallback pause.
- `explore.ts`: log in, open each account page with network logging; dump captured JSON response URLs/shapes and page HTML to `data/debug/` (redacted of account numbers) to decide **JSON vs HTML** per account and to fill `selectors.ts`.
- **Exit criteria:** reliable login; known extraction path + selectors for chequing and Visa.

### Phase 2 — Scraper adapters & storage ✅

- `adapters/chequing.ts`, `adapters/visa.ts` implementing `fetchTransactions(account, from, to)`: JSON capture first, HTML fallback, "load more" until `< from`, drop pending.
- `normalize.ts`: date/amount parsers (EN/FR), sign normalization, integer cents; tests with captured samples.
- `merge.ts` + `store.ts`: ID dedup, categorize, backup, atomic write, `state.json`, lock file.
- Debug dumps on failure. CLI `npm run scrape` with per-account summary. `npm run recategorize`.
- **Exit criteria:** 2-month backfill succeeds; re-running produces 0 duplicates.

### Phase 3 — Server ✅

- Express app on `127.0.0.1:3001` with all endpoints in §4.5.
- `PUT /api/rules`: validation, rename propagation to overrides, auto-recategorize.
- `POST /api/scrape` spawning the scraper + SSE progress; 409 on lock.
- **Exit criteria:** endpoints covered by integration tests against a temp data dir.

### Phase 4 — Web dashboard ✅

- Vite + React + Recharts, dark theme, global filter state (date presets incl. This week default, accounts, categories).
- Transactions table: sort, search, inline override dropdown, Uncategorized highlight, "create rule from this".
- Charts: summary tiles with Δ vs previous period, category bar, weekly stacked bars, top merchants; click-to-filter.
- Sync now button with live progress + "last synced" indicator.
- **Exit criteria:** weekly review doable end-to-end from the browser.

### Phase 5 — Settings page ✅

- Category CRUD, reorder (drag), color picker, exclude toggle, delete warning.
- Keyword editing with live match preview (`/api/rules/preview`).
- Account nicknames editor.
- **Exit criteria:** editing a rule immediately updates table and charts.

### Phase 6 — Hardening

- Tune starter rules against real data until Uncategorized is small.
- Verify Transfer rules remove credit-card-payment double counting.
- README with weekly workflow and "RBC changed its UI" troubleshooting (where debug dumps land, where selectors live).

### Later (out of v1 scope)

- launchd Sunday reminder / scheduled run with macOS notification.
- Pending transactions, budgets per category, USD handling, data encryption at rest.
