import { useState } from 'react';
import type { BalanceItem, Config } from '@moneytracker/shared';
import type { Balances } from '../api.ts';
import { formatShort, toIso } from '../lib/dates.ts';
import { formatCurrency, formatMoney } from '../lib/stats.ts';

type Editing = { id: string | null; kind: BalanceItem['kind'] };

const asOf = (iso: string) => `as of ${formatShort(toIso(new Date(iso)))}`;

/**
 * Where you stand right now, independent of the date filters:
 * row 1 = what you have (bank balances + money owed to you), row 2 = what you owe.
 */
export function BalanceTiles({
  balances,
  config,
  onSaveItems,
}: {
  balances: Balances;
  config: Config;
  onSaveItems: (items: BalanceItem[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const { accounts, items } = balances;

  const enabled = Object.entries(config.accounts).filter(([, a]) => a.enabled);
  // Scraped accounts net into one tile: debit balances minus what's owed on credit cards.
  const bank = enabled
    .filter(([last4, a]) => a.source !== 'manual' && accounts[last4])
    .map(([last4, a]) => ({
      name: a.name,
      cents: a.type === 'credit' ? -accounts[last4]!.cents : accounts[last4]!.cents,
      asOf: accounts[last4]!.asOf,
    }));
  const bankTotal = bank.reduce((sum, b) => sum + b.cents, 0);
  const manualAccounts = enabled
    .filter(([last4, a]) => a.source === 'manual' && accounts[last4])
    .map(([last4, a]) => ({ last4, name: a.name, balance: accounts[last4]! }));
  const owedToMe = items.filter((i) => i.kind === 'owedToMe');
  const iOwe = items.filter((i) => i.kind === 'iOwe');

  const sum = (list: { cents: number }[]) => list.reduce((s, x) => s + x.cents, 0);
  const have = bankTotal + sum(manualAccounts.map((m) => m.balance)) + sum(owedToMe);
  const owe = sum(iOwe);

  const save = async (item: BalanceItem | null, removeId?: string) => {
    const next = items.filter((i) => i.id !== (item?.id ?? removeId));
    await onSaveItems(item ? [...next, item] : next);
    setEditing(null);
  };

  const itemTiles = (list: BalanceItem[], kind: BalanceItem['kind'], addLabel: string) => (
    <>
      {list.map((item) =>
        editing?.id === item.id ? (
          <ItemEditor
            key={item.id}
            item={item}
            kind={kind}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <button
            key={item.id}
            className="tile tile-button"
            onClick={() => setEditing({ id: item.id, kind })}
            title="Click to edit"
          >
            <div className="tile-label">{item.name}</div>
            <div className="tile-value">{formatMoney(item.cents)}</div>
            <div className="tile-delta">{kind === 'owedToMe' ? 'owes you' : 'you owe'}</div>
          </button>
        ),
      )}
      {editing && editing.id === null && editing.kind === kind ? (
        <ItemEditor item={null} kind={kind} onSave={save} onCancel={() => setEditing(null)} />
      ) : (
        <button className="tile tile-add" onClick={() => setEditing({ id: null, kind })}>
          + {addLabel}
        </button>
      )}
    </>
  );

  return (
    <section className="balances">
      <div className="balances-head">
        <span>
          What I have <strong>{formatMoney(have)}</strong>
        </span>
        <span className="spacer" />
        <span>
          Net position <strong className="balances-net">{formatMoney(have - owe)}</strong>
        </span>
      </div>
      <div className="balance-row">
        <div className="tile">
          <div className="tile-label">
            {bank.length ? bank.map((b) => b.name).join(' − ') : 'Bank accounts'}
          </div>
          <div className="tile-value">{bank.length ? formatMoney(bankTotal) : '—'}</div>
          <div className="tile-delta">
            {bank.length
              ? `${bank.map((b) => `${b.name} ${formatMoney(b.cents)}`).join(' · ')} · ${asOf(bank[0]!.asOf)}`
              : 'Sync once to capture balances'}
          </div>
        </div>
        {manualAccounts.map((m) => (
          <div className="tile" key={m.last4}>
            <div className="tile-label">{m.name}</div>
            <div className="tile-value">{formatMoney(m.balance.cents)}</div>
            <div className="tile-delta">
              {m.balance.original &&
                `${formatCurrency(m.balance.original.amountCents, m.balance.original.currency)} · `}
              {asOf(m.balance.asOf)}
            </div>
          </div>
        ))}
        {itemTiles(owedToMe, 'owedToMe', 'Someone owes me')}
      </div>

      <div className="balances-head">
        <span>
          What I owe <strong>{formatMoney(owe)}</strong>
        </span>
      </div>
      <div className="balance-row">{itemTiles(iOwe, 'iOwe', 'I owe someone')}</div>
    </section>
  );
}

function ItemEditor({
  item,
  kind,
  onSave,
  onCancel,
}: {
  item: BalanceItem | null;
  kind: BalanceItem['kind'];
  onSave: (item: BalanceItem | null, removeId?: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(item?.name ?? '');
  const [amount, setAmount] = useState(item ? (item.cents / 100).toFixed(2) : '');
  const [error, setError] = useState<string | null>(null);
  const cents = Math.round(Number(amount.replace(',', '.')) * 100);
  const valid = name.trim() !== '' && amount.trim() !== '' && Number.isFinite(cents) && cents >= 0;

  const run = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  const submit = () =>
    valid &&
    run(() => onSave({ id: item?.id ?? crypto.randomUUID(), kind, name: name.trim(), cents }));

  return (
    <form
      className="tile tile-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <input
        className="control"
        placeholder={kind === 'owedToMe' ? 'Who owes you?' : 'Who do you owe?'}
        value={name}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
        autoFocus
      />
      <input
        className="control"
        placeholder="Amount (CAD)"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      {error && <div className="warn-label">{error}</div>}
      <div className="tile-editor-actions">
        {item && (
          <button
            type="button"
            className="btn ghost"
            onClick={() => void run(() => onSave(null, item.id))}
          >
            Delete
          </button>
        )}
        <span className="spacer" />
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn primary" disabled={!valid}>
          Save
        </button>
      </div>
    </form>
  );
}
