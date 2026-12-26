// Phase 1 exploration: sign in, let the user click through each account, and record what RBC
// serves (JSON API responses + page HTML + screenshots) so we can decide JSON vs HTML per account
// and fill in selectors.ts. Output: data/debug/explore-<timestamp>/ (redacted, gitignored).
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Page, Response } from 'playwright';
import { launchBrowser, login } from './login.ts';
import { DEBUG_DIR } from './paths.ts';
import { ask } from './prompt.ts';
import { redactJson, redactText } from './redact.ts';

const RBC_HOST = /(^|\.)(royalbank\.com|rbc\.com|rbcroyalbank\.com)$/i;
const TXN_KEY_HINTS = /amount|amt|date|description|desc|merchant|posted|transaction/i;

type Captured = {
  file: string;
  step: string;
  method: string;
  status: number;
  url: string;
  query: Record<string, string>;
  requestHeaders: string[]; // names only, never values
  requestBody?: unknown; // redacted
  bytes: number;
  fingerprints?: Fingerprint[];
  transactionLike: { path: string; count: number; keys: string[] }[];
};

// Hashed candidate-id fields per row, so a second session can tell which ids are stable
// without the raw values ever being written to disk.
type Fingerprint = {
  date: unknown;
  amount: unknown;
  id: string | null;
  transactionId: string | null;
  transactionOffsetKey: string | null;
};

const hash = (v: unknown) =>
  v == null ? null : createHash('sha256').update(String(v)).digest('hex').slice(0, 12);

function fingerprints(raw: unknown): Fingerprint[] | undefined {
  const list = (raw as { transactionList?: Record<string, unknown>[] })?.transactionList;
  if (!Array.isArray(list)) return undefined;
  return list.map((r) => ({
    date: r.bookingDate,
    amount: r.amount,
    id: hash(r.id),
    transactionId: hash(r.transactionId),
    transactionOffsetKey: hash(r.transactionOffsetKey),
  }));
}

function requestBody(res: Response): unknown {
  const body = res.request().postData();
  if (!body) return undefined;
  try {
    return redactJson(JSON.parse(body));
  } catch {
    return redactText(body);
  }
}

/** Finds arrays of objects that look like transaction lists (≥2 transaction-ish keys). */
function findTransactionLike(value: unknown, at = '$'): Captured['transactionLike'] {
  const hits: Captured['transactionLike'] = [];
  if (Array.isArray(value)) {
    const first = value[0];
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      const keys = Object.keys(first);
      if (keys.filter((k) => TXN_KEY_HINTS.test(k)).length >= 2) {
        hits.push({ path: at, count: value.length, keys });
      }
    }
    value.slice(0, 1).forEach((v) => hits.push(...findTransactionLike(v, `${at}[0]`)));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) hits.push(...findTransactionLike(v, `${at}.${k}`));
  }
  return hits;
}

async function main() {
  const outDir = path.join(DEBUG_DIR, `explore-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  await fs.mkdir(path.join(outDir, 'responses'), { recursive: true });

  const { context, page } = await launchBrowser();
  const captured: Captured[] = [];
  let step = 'login';
  let n = 0;

  page.on('response', async (res: Response) => {
    try {
      const url = new URL(res.url());
      if (!RBC_HOST.test(url.hostname)) return;
      if (!(res.headers()['content-type'] ?? '').includes('json')) return;
      if (step === 'login') return; // never record auth traffic
      const raw = await res.json();
      const body = redactJson(raw);
      const file = `responses/${String(++n).padStart(3, '0')}-${step}.json`;
      const text = JSON.stringify(body, null, 2);
      await fs.writeFile(path.join(outDir, file), text);
      captured.push({
        file,
        step,
        method: res.request().method(),
        status: res.status(),
        url: redactText(`${url.origin}${url.pathname}`),
        query: Object.fromEntries([...url.searchParams].map(([k, v]) => [k, redactText(v)])),
        requestHeaders: Object.keys(await res.request().allHeaders()),
        requestBody: requestBody(res),
        bytes: text.length,
        fingerprints: fingerprints(raw),
        transactionLike: findTransactionLike(body),
      });
    } catch {
      // body unavailable (redirect, aborted, non-JSON despite header) — ignore
    }
  });

  await login(page);
  step = 'summary';
  await page.waitForLoadState('networkidle').catch(() => {});
  await snapshot(page, outDir, step);

  console.log(`
Now click into each account in the browser (e.g. chequing, then Visa).
On each account, change the period / date-range selector to something longer (e.g. 3 months
or a custom range) and click "load more" if offered, so we learn the date-range parameters.
After each page has fully loaded, come back here and type a short label.`);

  for (;;) {
    const label = await ask('Label for the current page (e.g. "chequing", "visa"), or "done":');
    if (!label || label.toLowerCase() === 'done') break;
    step = label.replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
    await page.waitForLoadState('networkidle').catch(() => {});
    await snapshot(page, outDir, step);
    console.log(`✓ Saved "${step}". Navigate to the next account, or type "done".`);
  }

  await fs.writeFile(path.join(outDir, 'index.json'), JSON.stringify(captured, null, 2));
  await context.close();

  const likely = captured.filter((c) => c.transactionLike.length);
  console.log(`\nSaved ${captured.length} JSON responses to ${outDir}`);
  console.log(`${likely.length} look like transaction lists:`);
  for (const c of likely) {
    for (const t of c.transactionLike)
      console.log(`  [${c.step}] ${c.url} → ${t.path} (${t.count} rows)`);
  }
}

async function snapshot(page: Page, outDir: string, step: string) {
  const html = redactText(await page.content());
  await fs.writeFile(path.join(outDir, `${step}.html`), html);
  await fs.writeFile(path.join(outDir, `${step}.url.txt`), redactText(page.url()));
  // Screenshots can't be redacted; they stay local in the gitignored data/ folder.
  await page.screenshot({ path: path.join(outDir, `${step}.png`), fullPage: true });
}

main().catch((err) => {
  console.error('✗ Exploration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
