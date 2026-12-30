import fs from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Rules, Transaction } from '@moneytracker/shared';

// Point the store at a temp directory before any module reads MONEYTRACKER_ROOT.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mt-api-'));
process.env.MONEYTRACKER_ROOT = root;
const { createApp } = await import('../src/app.ts');

const rules: Rules = {
  categories: [
    { name: 'Groceries', color: '#4ade80', excludeFromSpending: false, match: ['metro'] },
    { name: 'Gifts', color: '#e879f9', excludeFromSpending: false, match: [] },
  ],
};
const tx = (id: string, date: string, description: string, accountId = '8315'): Transaction => ({
  id,
  accountId,
  date,
  description,
  amountCents: -1000,
  category: description === 'METRO' ? 'Groceries' : 'Uncategorized',
  source: 'json',
  scrapedAt: 'x',
});

let server: Server;
let base: string;
const api = (p: string, init?: { method?: string; body?: unknown }) =>
  fetch(base + p, {
    method: init?.method ?? 'GET',
    headers: { 'content-type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
const json = async <T>(res: Response | Promise<Response>) => (await (await res).json()) as T;
const readTx = async (): Promise<Transaction[]> =>
  JSON.parse(await fs.readFile(path.join(root, 'data/transactions.json'), 'utf8'));

beforeAll(async () => {
  await fs.mkdir(path.join(root, 'data'));
  await fs.writeFile(path.join(root, 'rules.json'), JSON.stringify(rules));
  await fs.writeFile(
    path.join(root, 'data/transactions.json'),
    JSON.stringify([tx('a', '2026-12-10', 'METRO'), tx('b', '2026-11-05', 'XYZ', '8943')]),
  );
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await fs.rm(root, { recursive: true });
});

describe('API', () => {
  it('lists and filters transactions', async () => {
    expect(await (await api('/api/transactions')).json()).toHaveLength(2);
    const filtered = await json<Transaction[]>(
      api('/api/transactions?from=2026-12-01&accounts=8315'),
    );
    expect(filtered.map((t) => t.id)).toEqual(['a']);
    const byCat = await json<Transaction[]>(api('/api/transactions?categories=Uncategorized'));
    expect(byCat.map((t) => t.id)).toEqual(['b']);
  });

  it('sets and clears overrides', async () => {
    let res = await api('/api/transactions/a', {
      method: 'PATCH',
      body: { categoryOverride: 'Gifts' },
    });
    expect(res.status).toBe(200);
    expect((await readTx()).find((t) => t.id === 'a')!.categoryOverride).toBe('Gifts');

    res = await api('/api/transactions/a', { method: 'PATCH', body: { categoryOverride: 'Nope' } });
    expect(res.status).toBe(400);
    res = await api('/api/transactions/zzz', { method: 'PATCH', body: { categoryOverride: null } });
    expect(res.status).toBe(404);

    res = await api('/api/transactions/a', { method: 'PATCH', body: { categoryOverride: null } });
    expect(res.status).toBe(200);
    expect((await readTx()).find((t) => t.id === 'a')).not.toHaveProperty('categoryOverride');
  });

  it('sets, trims, and clears notes independently of overrides', async () => {
    await api('/api/transactions/a', { method: 'PATCH', body: { categoryOverride: 'Gifts' } });
    let res = await api('/api/transactions/a', {
      method: 'PATCH',
      body: { note: '  Birthday gift for Sam  ' },
    });
    expect(res.status).toBe(200);
    let a = (await readTx()).find((t) => t.id === 'a')!;
    expect(a).toMatchObject({ note: 'Birthday gift for Sam', categoryOverride: 'Gifts' });

    res = await api('/api/transactions/a', { method: 'PATCH', body: { note: 'x'.repeat(501) } });
    expect(res.status).toBe(400);
    res = await api('/api/transactions/a', { method: 'PATCH', body: {} });
    expect(res.status).toBe(400);

    await api('/api/transactions/a', { method: 'PATCH', body: { note: '   ' } });
    await api('/api/transactions/a', { method: 'PATCH', body: { categoryOverride: null } });
    a = (await readTx()).find((t) => t.id === 'a')!;
    expect(a).not.toHaveProperty('note');
    expect(a).not.toHaveProperty('categoryOverride');
  });

  it('links a transaction to others, rejecting unknown ids and self-links', async () => {
    let res = await api('/api/transactions/b', {
      method: 'PATCH',
      body: { linkedTo: ['a', 'a'] },
    });
    expect(res.status).toBe(200);
    expect((await readTx()).find((t) => t.id === 'b')).toMatchObject({ linkedTo: ['a'] });

    for (const linkedTo of [['nope'], ['b'], 'a', [1]]) {
      res = await api('/api/transactions/b', { method: 'PATCH', body: { linkedTo } });
      expect(res.status).toBe(400);
    }

    await api('/api/transactions/b', { method: 'PATCH', body: { linkedTo: [] } });
    expect((await readTx()).find((t) => t.id === 'b')).not.toHaveProperty('linkedTo');
  });

  it('stores manual balance items and validates them', async () => {
    expect(await json(api('/api/balances'))).toEqual({ accounts: {}, items: [] });
    const items = [{ id: '1', kind: 'owedToMe', name: ' Aziz ', cents: 20000 }];
    let res = await api('/api/balances/items', { method: 'PUT', body: items });
    expect(res.status).toBe(200);
    expect(await json(api('/api/balances'))).toMatchObject({
      items: [{ id: '1', kind: 'owedToMe', name: 'Aziz', cents: 20000 }],
    });
    for (const bad of [
      {},
      [{ ...items[0], kind: 'x' }],
      [{ ...items[0], cents: -1 }],
      [items[0], items[0]],
    ]) {
      res = await api('/api/balances/items', { method: 'PUT', body: bad });
      expect(res.status).toBe(400);
    }
  });

  it('previews keywords', async () => {
    const res = await api('/api/rules/preview', { method: 'POST', body: { keyword: 'xyz' } });
    expect((await json<{ count: number }>(res)).count).toBe(1);
    const bad = await api('/api/rules/preview', { method: 'POST', body: { keyword: '/(/' } });
    expect(bad.status).toBe(400);
  });

  it('rejects invalid rules', async () => {
    const res = await api('/api/rules', {
      method: 'PUT',
      body: {
        rules: { categories: [{ name: '', color: 'x', excludeFromSpending: false, match: [] }] },
      },
    });
    expect(res.status).toBe(400);
    expect((await json<{ errors: string[] }>(res)).errors.length).toBeGreaterThan(0);
  });

  it('saves rules and recategorizes, propagating renames', async () => {
    await api('/api/transactions/b', { method: 'PATCH', body: { categoryOverride: 'Gifts' } });
    const next: Rules = {
      categories: [
        { name: 'Groceries', color: '#4ade80', excludeFromSpending: false, match: ['metro'] },
        { name: 'Shopping', color: '#60a5fa', excludeFromSpending: false, match: ['xyz'] },
        { name: 'Presents', color: '#e879f9', excludeFromSpending: false, match: [] },
      ],
    };
    const res = await api('/api/rules', {
      method: 'PUT',
      body: { rules: next, renames: { Gifts: 'Presents' } },
    });
    expect(await res.json()).toMatchObject({
      changed: 1,
      renamedOverrides: 1,
      clearedOverrides: 0,
    });
    const b = (await readTx()).find((t) => t.id === 'b')!;
    expect(b).toMatchObject({ category: 'Shopping', categoryOverride: 'Presents' });
    expect(JSON.parse(await fs.readFile(path.join(root, 'rules.json'), 'utf8'))).toEqual(next);
  });

  it('validates and saves config', async () => {
    const bad = await api('/api/config', { method: 'PUT', body: { accounts: { abc: {} } } });
    expect(bad.status).toBe(400);
    const good = {
      accounts: {
        '8315': { name: 'Chequing', type: 'debit', rbcAccountId: 'C001', enabled: true },
      },
    };
    expect((await api('/api/config', { method: 'PUT', body: good })).status).toBe(200);
    expect(await (await api('/api/config')).json()).toEqual(good);
  });

  it('refuses to scrape when scraping is turned off', async () => {
    const current = await json<Record<string, unknown>>(api('/api/config'));
    await api('/api/config', { method: 'PUT', body: { ...current, scrapingEnabled: false } });
    const res = await api('/api/scrape', { method: 'POST' });
    expect(res.status).toBe(403);
    await api('/api/config', { method: 'PUT', body: current });
  });

  it('lists parsers and imports a statement, previewing first and skipping re-imports', async () => {
    const parsers = await json<{ id: string }[]>(api('/api/import/parsers'));
    expect(parsers.map((p) => p.id)).toEqual(['rbc-pdf', 'boursobank-pdf', 'wise-csv']);

    const csv = [
      '"TransferWise ID",Date,Amount,Currency,Description,"Payment Reference","Exchange To","Exchange Rate",Merchant',
      'CARD-1,05-12-2026,-12.50,CAD,"Card transaction of 12.50 CAD issued by Metro","",,,"METRO"',
    ].join('\n');
    const body = { parser: 'wise-csv', account: '8315', data: Buffer.from(csv).toString('base64') };
    const before = (await readTx()).length;

    const preview = await json<{ added: number }>(
      api('/api/import', { method: 'POST', body: { ...body, dryRun: true } }),
    );
    expect(preview.added).toBe(1);
    expect(await readTx()).toHaveLength(before); // dry run writes nothing

    const done = await json<{ added: number }>(api('/api/import', { method: 'POST', body }));
    expect(done.added).toBe(1);
    const imported = (await readTx()).find((t) => t.id === 'wise:CARD-1');
    expect(imported).toMatchObject({ amountCents: -1250, category: 'Groceries' });

    const again = await json<{ added: number; alreadyImported: number }>(
      api('/api/import', { method: 'POST', body }),
    );
    expect(again).toMatchObject({ added: 0, alreadyImported: 1 });
  });

  it('rejects unreadable statements with a 400', async () => {
    const res = await api('/api/import', {
      method: 'POST',
      body: { parser: 'rbc-pdf', data: Buffer.from('not a pdf').toString('base64') },
    });
    expect(res.status).toBe(400);
  });

  it('reports status', async () => {
    expect(await (await api('/api/status')).json()).toEqual({
      lastSuccessfulSync: null,
      scraping: false,
      dataRoot: root,
    });
  });
});
