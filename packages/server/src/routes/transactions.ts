import { Router } from 'express';
import { UNCATEGORIZED, effectiveCategory } from '@moneytracker/shared';
import { FILES, loadRules, loadTransactions, writeJsonAtomic } from '@moneytracker/shared/store';
import { serialize } from '../serialize.ts';

export const transactions = Router();

const list = (v: unknown) =>
  typeof v === 'string' && v ? new Set(v.split(',').map((s) => s.trim())) : null;

// GET /api/transactions?from=YYYY-MM-DD&to=YYYY-MM-DD&accounts=8315,8943&categories=Groceries
transactions.get('/', async (req, res) => {
  const { from, to } = req.query;
  const accounts = list(req.query.accounts);
  const categories = list(req.query.categories);
  const all = await loadTransactions();
  res.json(
    all.filter(
      (t) =>
        (typeof from !== 'string' || t.date >= from) &&
        (typeof to !== 'string' || t.date <= to) &&
        (!accounts || accounts.has(t.accountId)) &&
        (!categories || categories.has(effectiveCategory(t))),
    ),
  );
});

// PATCH /api/transactions/:id  { categoryOverride: string | null }
transactions.patch('/:id', async (req, res) => {
  const override: unknown = req.body?.categoryOverride;
  if (override !== null && typeof override !== 'string') {
    res.status(400).json({ error: 'categoryOverride must be a string or null' });
    return;
  }

  const result = await serialize(async () => {
    const [all, rules] = await Promise.all([loadTransactions(), loadRules()]);
    const names = new Set([UNCATEGORIZED, ...rules.categories.map((c) => c.name)]);
    if (override !== null && !names.has(override))
      return { status: 400, error: 'Unknown category' };

    const i = all.findIndex((t) => t.id === req.params.id);
    if (i === -1) return { status: 404, error: 'Transaction not found' };

    const { categoryOverride: _previous, ...rest } = all[i]!;
    all[i] = override === null ? rest : { ...rest, categoryOverride: override };
    await writeJsonAtomic(FILES.transactions, all);
    return { status: 200, transaction: all[i] };
  });

  if (result.status !== 200) res.status(result.status).json({ error: result.error });
  else res.json(result.transaction);
});
