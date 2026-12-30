import express, { Router } from 'express';
import { PARSERS, importStatement } from '@moneytracker/importers';
import { serialize } from '../serialize.ts';

export const importer = Router();

// Statement files arrive base64-encoded in JSON; PDFs can be a few MB.
importer.use(express.json({ limit: '25mb' }));

// GET /api/import/parsers → [{ id, label, accept, needsAccount }]
importer.get('/parsers', (_req, res) => {
  res.json(
    PARSERS.map(({ id, label, accept, needsAccount }) => ({ id, label, accept, needsAccount })),
  );
});

// POST /api/import  { parser, data: base64, account?, dryRun? } → ImportResult
// With dryRun, nothing is written: the result says what importing would do.
importer.post('/', async (req, res) => {
  const { parser, data, account, dryRun } = req.body ?? {};
  if (typeof parser !== 'string' || typeof data !== 'string') {
    res.status(400).json({ error: 'Body must be { parser, data (base64), account?, dryRun? }' });
    return;
  }
  if (account !== undefined && (typeof account !== 'string' || !/^\d{4}$/.test(account))) {
    res.status(400).json({ error: 'account must be 4 digits' });
    return;
  }
  const run = () =>
    importStatement({
      parser,
      data: new Uint8Array(Buffer.from(data, 'base64')),
      accountId: account,
      dryRun: dryRun === true,
    });
  try {
    res.json(await (dryRun === true ? run() : serialize(run)));
  } catch (err) {
    // Parse problems are the file's fault, not the server's.
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
