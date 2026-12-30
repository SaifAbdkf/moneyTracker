import express, { type ErrorRequestHandler } from 'express';
import { balances } from './routes/balances.ts';
import { config } from './routes/config.ts';
import { importer } from './routes/import.ts';
import { rules } from './routes/rules.ts';
import { scrape, status } from './routes/scrape.ts';
import { transactions } from './routes/transactions.ts';

export function createApp() {
  const app = express();
  // Before the global body parser: it takes its own, larger limit for statement files.
  app.use('/api/import', importer);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/transactions', transactions);
  app.use('/api/rules', rules);
  app.use('/api/config', config);
  app.use('/api/balances', balances);
  app.use('/api/status', status);
  app.use('/api/scrape', scrape);

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Internal error' });
  };
  app.use(onError);
  return app;
}
