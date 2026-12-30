import { Router } from 'express';
import type { Config } from '@moneytracker/shared';
import { FILES, loadConfig, writeJsonAtomic } from '@moneytracker/shared/store';
import { serialize } from '../serialize.ts';

export const config = Router();

function validateConfig(body: unknown): string[] {
  const accounts = (body as Config | undefined)?.accounts;
  if (!accounts || typeof accounts !== 'object') return ['Body must be { accounts: {...} }'];
  const errors: string[] = [];
  const scraping = (body as Config).scrapingEnabled;
  if (scraping !== undefined && typeof scraping !== 'boolean')
    errors.push('scrapingEnabled must be true or false');
  for (const [last4, a] of Object.entries(accounts)) {
    if (!/^\d{4}$/.test(last4)) errors.push(`Account key "${last4}" must be the last 4 digits`);
    if (typeof a?.name !== 'string' || !a.name.trim()) errors.push(`Account ${last4} needs a name`);
    if (a?.type !== 'debit' && a?.type !== 'credit')
      errors.push(`Account ${last4} has invalid type`);
    if (typeof a?.rbcAccountId !== 'string') errors.push(`Account ${last4} needs rbcAccountId`);
    if (typeof a?.enabled !== 'boolean') errors.push(`Account ${last4} needs enabled true/false`);
  }
  return errors;
}

config.get('/', async (_req, res) => {
  res.json(await loadConfig());
});

config.put('/', async (req, res) => {
  const errors = validateConfig(req.body);
  if (errors.length) {
    res.status(400).json({ errors });
    return;
  }
  await serialize(() => writeJsonAtomic(FILES.config, req.body));
  res.json(req.body);
});
