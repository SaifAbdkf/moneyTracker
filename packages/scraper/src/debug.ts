import fs from 'node:fs/promises';
import path from 'node:path';
import type { Page } from 'playwright';
import { redactText } from './redact.ts';

/** Saves redacted HTML, URL and a screenshot of the page as <dir>/<name>.* */
export async function snapshot(page: Page, dir: string, name: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${name}.html`), redactText(await page.content()));
  await fs.writeFile(path.join(dir, `${name}.url.txt`), redactText(page.url()));
  // Screenshots can't be redacted; they stay local in the gitignored data/ folder.
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true });
}
