import { useEffect, useRef, useState } from 'react';
import type { Config } from '@moneytracker/shared';
import { api, type ImportResult, type ParserInfo } from '../api.ts';
import { formatShort } from '../lib/dates.ts';
import { formatMoney } from '../lib/stats.ts';

const PARSER_KEY = 'moneytracker.importParser';

type Item = {
  key: string;
  name: string;
  data: string; // base64
  status: 'checking' | 'ready' | 'importing' | 'done' | 'error';
  result?: ImportResult;
  error?: string;
};

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function remembered(): string | null {
  try {
    return localStorage.getItem(PARSER_KEY);
  } catch {
    return null;
  }
}

/** Drop statement files, pick the bank's parser, preview what's new, then import. */
export function ImportDialog({
  config,
  onImported,
  onClose,
}: {
  config: Config;
  onImported: () => Promise<void>;
  onClose: () => void;
}) {
  const [parsers, setParsers] = useState<ParserInfo[]>([]);
  const [parserId, setParserId] = useState<string | null>(remembered);
  const [account, setAccount] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
    api
      .parsers()
      .then((list) => {
        setParsers(list);
        setParserId((id) => (list.some((p) => p.id === id) ? id : (list[0]?.id ?? null)));
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : String(err)));
  }, []);

  const parser = parsers.find((p) => p.id === parserId);
  const accounts = Object.entries(config.accounts);

  const pickParser = (id: string) => {
    setParserId(id);
    setItems([]); // previews were made with the other parser
    try {
      localStorage.setItem(PARSER_KEY, id);
    } catch {
      // storage unavailable — the choice just won't be remembered
    }
  };

  const update = (key: string, patch: Partial<Item>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const send = (item: Pick<Item, 'data'>, dryRun: boolean) =>
    api.importStatement({
      parser: parser!.id,
      data: item.data,
      ...(parser!.needsAccount ? { account } : {}),
      dryRun,
    });

  const addFiles = async (files: FileList | null) => {
    if (!files?.length || !parser) return;
    for (const file of Array.from(files)) {
      const item: Item = {
        key: crypto.randomUUID(),
        name: file.name,
        data: toBase64(await file.arrayBuffer()),
        status: 'checking',
      };
      setItems((list) => [...list, item]);
      send(item, true)
        .then((result) => update(item.key, { status: 'ready', result }))
        .catch((err) => update(item.key, { status: 'error', error: String(err.message ?? err) }));
    }
  };

  const ready = items.filter((i) => i.status === 'ready' && i.result!.added > 0);
  const busy = items.some((i) => i.status === 'checking' || i.status === 'importing');

  const importAll = async () => {
    for (const item of ready) {
      update(item.key, { status: 'importing' });
      try {
        update(item.key, { status: 'done', result: await send(item, false) });
      } catch (err) {
        update(item.key, {
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    await onImported();
  };

  const needsAccount = parser?.needsAccount && !account;

  return (
    <dialog ref={dialog} className="dialog import-dialog" onClose={onClose}>
      <h2>Import statements</h2>
      <p className="muted">
        Drop statement files from your bank. Rows already in your data (imported before, or scraped)
        are skipped, so importing the same file twice is safe.
      </p>
      {loadError && <p className="warn-label">{loadError}</p>}

      <label className="field">
        Statement format
        <select
          className="control"
          value={parserId ?? ''}
          onChange={(e) => pickParser(e.target.value)}
        >
          {parsers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {parser?.needsAccount && (
        <label className="field">
          Account (this format doesn't say which one)
          <select
            className="control"
            value={account}
            onChange={(e) => {
              setAccount(e.target.value);
              setItems([]);
            }}
          >
            <option value="" disabled>
              Choose an account…
            </option>
            {accounts.map(([last4, a]) => (
              <option key={last4} value={last4}>
                {a.name} ••{last4}
              </option>
            ))}
          </select>
        </label>
      )}

      <div
        className={`drop-zone ${dragging ? 'dragging' : ''} ${needsAccount ? 'disabled' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!needsAccount) addFiles(e.dataTransfer.files);
        }}
        onClick={() => !needsAccount && input.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && !needsAccount && input.current?.click()}
      >
        {needsAccount ? (
          'Choose an account first'
        ) : (
          // One element: as separate flex items, the text and link would lose the space between.
          <span>
            Drop {parser?.accept ?? ''} files here, or <span className="link">browse</span>
          </span>
        )}
        <input
          ref={input}
          type="file"
          accept={parser?.accept}
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {items.length > 0 && (
        <ul className="import-list">
          {items.map((item) => (
            <ImportRow key={item.key} item={item} />
          ))}
        </ul>
      )}

      <div className="dialog-actions">
        <button className="btn ghost" onClick={onClose}>
          {items.some((i) => i.status === 'done') ? 'Close' : 'Cancel'}
        </button>
        <button className="btn primary" onClick={importAll} disabled={busy || !ready.length}>
          {ready.length
            ? `Import ${ready.reduce((n, i) => n + i.result!.added, 0)} new transaction(s)`
            : 'Import'}
        </button>
      </div>
    </dialog>
  );
}

function ImportRow({ item }: { item: Item }) {
  const r = item.result;
  const skipped = r ? r.alreadyImported + r.duplicates : 0;
  return (
    <li className={`import-item ${item.status}`}>
      <div className="import-name">
        <span>{item.name}</span>
        <span className="muted">
          {item.status === 'checking' && 'Reading…'}
          {item.status === 'importing' && 'Importing…'}
          {item.status === 'done' && `✓ ${r!.added} imported`}
          {item.status === 'ready' && (r!.added ? `${r!.added} new` : 'Nothing new')}
        </span>
      </div>
      {item.error && <div className="warn-label">{item.error}</div>}
      {r && (
        <div className="muted import-meta">
          {r.accountName} ••{r.accountId}
          {r.period && ` · ${formatShort(r.period.from)} → ${formatShort(r.period.to)}`}
          {` · ${r.rows} rows`}
          {skipped > 0 && ` · ${skipped} already in your data`}
          {r.closingBalance && ` · closing balance ${formatMoney(r.closingBalance.cents)}`}
          {r.newAccount && item.status !== 'done' && ' · new account, will be added'}
        </div>
      )}
    </li>
  );
}
