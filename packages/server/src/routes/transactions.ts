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

export const MAX_NOTE_LENGTH = 500;
export const MAX_LINKS = 20;

// PATCH /api/transactions/:id
//   { categoryOverride?: string | null, note?: string | null, linkedTo?: string[] | null }
// Each field is optional; null (or an empty note / empty list) removes it.
transactions.patch('/:id', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const hasOverride = 'categoryOverride' in body;
  const hasNote = 'note' in body;
  const override = body.categoryOverride;
  const note = typeof body.note === 'string' ? body.note.trim() : body.note;
  const hasLinks = 'linkedTo' in body;
  const links = body.linkedTo;

  if (!hasOverride && !hasNote && !hasLinks) {
    res
      .status(400)
      .json({ error: 'Nothing to update: send categoryOverride, note and/or linkedTo' });
    return;
  }
  if (
    hasLinks &&
    links !== null &&
    !(
      Array.isArray(links) &&
      links.length <= MAX_LINKS &&
      links.every((l) => typeof l === 'string')
    )
  ) {
    res.status(400).json({ error: `linkedTo must be null or up to ${MAX_LINKS} transaction ids` });
    return;
  }
  if (hasOverride && override !== null && typeof override !== 'string') {
    res.status(400).json({ error: 'categoryOverride must be a string or null' });
    return;
  }
  if (hasNote && note !== null && typeof note !== 'string') {
    res.status(400).json({ error: 'note must be a string or null' });
    return;
  }
  if (typeof note === 'string' && note.length > MAX_NOTE_LENGTH) {
    res.status(400).json({ error: `note must be at most ${MAX_NOTE_LENGTH} characters` });
    return;
  }

  const result = await serialize(async () => {
    const [all, rules] = await Promise.all([loadTransactions(), loadRules()]);
    const names = new Set([UNCATEGORIZED, ...rules.categories.map((c) => c.name)]);
    if (hasOverride && typeof override === 'string' && !names.has(override)) {
      return { status: 400, error: 'Unknown category' };
    }

    const i = all.findIndex((t) => t.id === req.params.id);
    if (i === -1) return { status: 404, error: 'Transaction not found' };

    const linkIds = Array.isArray(links) ? [...new Set(links as string[])] : [];
    const known = new Set(all.map((x) => x.id));
    if (linkIds.some((id) => id === req.params.id || !known.has(id))) {
      return { status: 400, error: 'linkedTo must reference other existing transactions' };
    }

    let t = all[i]!;
    if (hasOverride) {
      const { categoryOverride: _previous, ...rest } = t;
      t = typeof override === 'string' ? { ...rest, categoryOverride: override } : rest;
    }
    if (hasNote) {
      const { note: _previous, ...rest } = t;
      t = typeof note === 'string' && note ? { ...rest, note } : rest;
    }
    if (hasLinks) {
      const { linkedTo: _previous, ...rest } = t;
      t = linkIds.length ? { ...rest, linkedTo: linkIds } : rest;
    }
    all[i] = t;
    await writeJsonAtomic(FILES.transactions, all);
    return { status: 200, transaction: t };
  });

  if (result.status !== 200) res.status(result.status).json({ error: result.error });
  else res.json(result.transaction);
});
