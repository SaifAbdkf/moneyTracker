import { Router } from 'express';
import type { BalanceItem } from '@moneytracker/shared';
import { FILES, loadBalanceItems, loadState, writeJsonAtomic } from '@moneytracker/shared/store';
import { serialize } from '../serialize.ts';

export const balances = Router();

const MAX_ITEMS = 50;

function validateItems(body: unknown): string[] {
  if (!Array.isArray(body)) return ['Body must be an array of items'];
  if (body.length > MAX_ITEMS) return [`At most ${MAX_ITEMS} items`];
  const errors: string[] = [];
  const ids = new Set<string>();
  body.forEach((item: Partial<BalanceItem>, i) => {
    if (typeof item?.id !== 'string' || !item.id) errors.push(`Item ${i + 1} needs an id`);
    else if (ids.has(item.id)) errors.push(`Item ${i + 1} has a duplicate id`);
    else ids.add(item.id);
    if (item?.kind !== 'owedToMe' && item?.kind !== 'iOwe')
      errors.push(`Item ${i + 1} kind must be owedToMe or iOwe`);
    if (typeof item?.name !== 'string' || !item.name.trim() || item.name.length > 80)
      errors.push(`Item ${i + 1} needs a name (max 80 characters)`);
    if (!Number.isInteger(item?.cents) || item.cents! < 0)
      errors.push(`Item ${i + 1} amount must be a positive number of cents`);
  });
  return errors;
}

// GET /api/balances → { accounts: { [last4]: AccountBalance }, items: BalanceItem[] }
balances.get('/', async (_req, res) => {
  const [state, items] = await Promise.all([loadState(), loadBalanceItems()]);
  res.json({ accounts: state.balances ?? {}, items });
});

// PUT /api/balances/items  BalanceItem[]  (replaces the whole list)
balances.put('/items', async (req, res) => {
  const errors = validateItems(req.body);
  if (errors.length) {
    res.status(400).json({ errors });
    return;
  }
  const items = (req.body as BalanceItem[]).map(({ id, kind, name, cents }) => ({
    id,
    kind,
    name: name.trim(),
    cents,
  }));
  await serialize(() => writeJsonAtomic(FILES.balanceItems, items));
  res.json(items);
});
