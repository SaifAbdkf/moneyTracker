import { Router } from 'express';
import { keywordMatches, validateRules, type Rules } from '@moneytracker/shared';
import {
  FILES,
  backupTransactions,
  loadRules,
  loadTransactions,
  writeJsonAtomic,
} from '@moneytracker/shared/store';
import { applyRulesUpdate } from '../rules-update.ts';
import { serialize } from '../serialize.ts';

export const rules = Router();

const PREVIEW_SAMPLE = 10;

rules.get('/', async (_req, res) => {
  res.json(await loadRules());
});

// PUT /api/rules  { rules: Rules, renames?: { [oldName]: newName } }
// Validates, saves, and recategorizes every transaction in one step.
rules.put('/', async (req, res) => {
  const next = req.body?.rules as Rules | undefined;
  const renames = (req.body?.renames ?? {}) as Record<string, string>;
  if (!next || !Array.isArray(next.categories)) {
    res.status(400).json({ errors: ['Body must be { rules: { categories: [...] } }'] });
    return;
  }
  const errors = validateRules(next);
  if (errors.length) {
    res.status(400).json({ errors });
    return;
  }

  const result = await serialize(async () => {
    const update = applyRulesUpdate(await loadTransactions(), next, renames);
    await writeJsonAtomic(FILES.rules, next);
    if (update.changed || update.renamedOverrides || update.clearedOverrides) {
      await backupTransactions();
      await writeJsonAtomic(FILES.transactions, update.transactions);
    }
    return update;
  });

  res.json({
    rules: next,
    changed: result.changed,
    renamedOverrides: result.renamedOverrides,
    clearedOverrides: result.clearedOverrides,
  });
});

// POST /api/rules/preview  { keyword } → { count, sample } — live "matches N transactions"
rules.post('/preview', async (req, res) => {
  const keyword: unknown = req.body?.keyword;
  if (typeof keyword !== 'string' || !keyword.trim()) {
    res.status(400).json({ error: 'keyword is required' });
    return;
  }
  let matches;
  try {
    matches = (await loadTransactions()).filter((t) => keywordMatches(keyword, t));
  } catch {
    res.status(400).json({ error: 'Invalid regex' });
    return;
  }
  res.json({ count: matches.length, sample: matches.slice(0, PREVIEW_SAMPLE) });
});
