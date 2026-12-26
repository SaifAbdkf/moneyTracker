import { config as loadEnv } from 'dotenv';
import { chromium, type BrowserContext, type Locator, type Page } from 'playwright';
import { ENV_FILE, PROFILE_DIR } from './paths.ts';
import { waitForEnter } from './prompt.ts';
import { RBC } from './selectors.ts';

const PUSH_TIMEOUT_MS = 2 * 60_000;
const MANUAL_TIMEOUT_MS = 5 * 60_000;

function credentials() {
  loadEnv({ path: ENV_FILE, quiet: true });
  const username = process.env.RBC_USERNAME;
  const password = process.env.RBC_PASSWORD;
  if (!username || !password) {
    throw new Error('RBC_USERNAME and RBC_PASSWORD must be set in .env');
  }
  return { username, password };
}

export async function launchBrowser(): Promise<{ context: BrowserContext; page: Page }> {
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: false,
    channel: process.env.BROWSER_CHANNEL || undefined, // e.g. "chrome" if installed
    viewport: null,
    args: ['--start-maximized'],
  });
  const page = context.pages()[0] ?? (await context.newPage());
  return { context, page };
}

/** First candidate selector that becomes visible within the timeout, or null. */
async function firstVisible(
  page: Page,
  selectors: string[],
  timeout = 15_000,
): Promise<Locator | null> {
  const combined = page.locator(selectors.join(', ')).first();
  try {
    await combined.waitFor({ state: 'visible', timeout });
    return combined;
  } catch {
    return null;
  }
}

/** Best effort: clicks "Accept all cookies" if the banner shows up. */
export async function dismissCookies(page: Page, timeout = 5_000): Promise<void> {
  const button = page
    .locator(RBC.cookies.accept.join(', '))
    .or(page.getByRole('button', { name: RBC.cookies.acceptText }))
    .first();
  try {
    await button.waitFor({ state: 'visible', timeout });
    await button.click();
    console.log('✓ Accepted cookies');
  } catch {
    // no banner (already accepted in this profile)
  }
}

async function isOnSummary(page: Page): Promise<boolean> {
  if (RBC.summary.url.test(page.url())) return true;
  // The sign-in page itself links to "Credit cards" etc., so only trust text once we've left it.
  if (RBC.login.urlPattern.test(page.url())) return false;
  return page
    .getByText(RBC.summary.text)
    .first()
    .isVisible()
    .catch(() => false);
}

async function waitForSummary(page: Page, timeout: number): Promise<boolean> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await isOnSummary(page)) return true;
    await page.waitForTimeout(1_000);
  }
  return false;
}

/**
 * Lets the user finish something by hand. In a terminal they press Enter; when spawned by the
 * server ("Sync now") there's no stdin, so we wait for the accounts summary to appear instead.
 */
async function waitForManual(page: Page, message: string): Promise<void> {
  if (process.stdin.isTTY) return waitForEnter(message);
  console.log(`👉 ${message} (waiting up to 5 min)…`);
  await waitForSummary(page, MANUAL_TIMEOUT_MS);
}

async function fillCredentials(page: Page): Promise<boolean> {
  const { username, password } = credentials();

  const user = await firstVisible(page, RBC.login.username);
  if (!user) return false;
  await user.fill(username);

  // RBC sometimes splits login into two steps (username → Next → password).
  let pass = await firstVisible(page, RBC.login.password, 2_000);
  if (!pass) {
    await page.getByRole('button', { name: RBC.login.next }).first().click();
    pass = await firstVisible(page, RBC.login.password);
    if (!pass) return false;
  }
  await pass.fill(password);
  await page.getByRole('button', { name: RBC.login.submit }).first().click();
  return true;
}

/**
 * Signs in to RBC and waits until the accounts summary is showing.
 * Anything unexpected (new screen, captcha, timeout) falls back to the user finishing by hand.
 */
export async function login(page: Page): Promise<void> {
  await page.goto(RBC.signInUrl, { waitUntil: 'domcontentloaded' });

  if (await waitForSummary(page, 3_000)) {
    console.log('✓ Already signed in');
    return;
  }

  await dismissCookies(page);
  console.log('→ Filling credentials…');
  const filled = await fillCredentials(page).catch(() => false);
  if (!filled) {
    await waitForManual(
      page,
      'Could not auto-fill the login form. Sign in manually in the browser',
    );
  } else {
    console.log('📱 Approve the RBC notification on your phone (waiting up to 2 min)…');
  }

  if (await waitForSummary(page, PUSH_TIMEOUT_MS)) {
    console.log('✓ Signed in');
    return;
  }

  await waitForManual(page, 'Not on the accounts summary yet. Finish signing in manually');
  if (!(await isOnSummary(page))) {
    console.warn(
      '⚠ Accounts summary not detected; continuing anyway (summary selectors may need updating)',
    );
  }
}
