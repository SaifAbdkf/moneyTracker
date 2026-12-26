import { useEffect, useRef, useState } from 'react';
import { api, type Status } from '../api.ts';
import { timeAgo } from '../lib/dates.ts';

const STALE_DAYS = 7;

/** "Sync now" + last-synced indicator; streams the scraper's output into a log panel. */
export function SyncButton({ status, onDone }: { status: Status; onDone: () => void }) {
  const [running, setRunning] = useState(status.scraping);
  const [lines, setLines] = useState<string[] | null>(null);
  const [exitCode, setExitCode] = useState<number | null>(null);
  const logRef = useRef<HTMLPreElement>(null);
  const sourceRef = useRef<EventSource | null>(null);

  const follow = () => {
    sourceRef.current?.close();
    setLines([]);
    setExitCode(null);
    setRunning(true);
    const source = new EventSource('/api/scrape/events');
    sourceRef.current = source;
    source.addEventListener('line', (e) => setLines((l) => [...(l ?? []), JSON.parse(e.data)]));
    source.addEventListener('end', (e) => {
      setExitCode(JSON.parse(e.data).exitCode ?? null);
      setRunning(false);
      source.close();
      onDone();
    });
  };

  // A scrape started elsewhere (or before a page reload) — attach to it.
  useEffect(() => {
    if (status.scraping && !sourceRef.current) follow();
  }, []); // run once on mount

  useEffect(
    () => () => {
      sourceRef.current?.close();
      sourceRef.current = null;
    },
    [],
  );

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines]);

  const start = async () => {
    try {
      await api.startScrape();
    } catch (err) {
      if ((err as { status?: number }).status !== 409) {
        setLines([`✗ ${err instanceof Error ? err.message : String(err)}`]);
        return;
      }
    }
    follow();
  };

  const last = status.lastSuccessfulSync;
  const stale = !last || Date.now() - new Date(last).getTime() > STALE_DAYS * 864e5;

  return (
    <>
      <span className={stale ? 'warn-label' : 'muted'} title={last ?? undefined}>
        {stale && '⚠ '}
        {last ? `Synced ${timeAgo(last)}` : 'Never synced'}
      </span>
      <button className="btn primary" onClick={start} disabled={running}>
        {running ? 'Syncing…' : 'Sync now'}
      </button>
      {lines && (
        <div className="sync-log" role="log">
          <header>
            <span>
              {running
                ? 'Syncing — approve the push on your phone'
                : exitCode === 0
                  ? '✓ Sync complete'
                  : '✗ Sync failed'}
            </span>
            {!running && (
              <button className="btn ghost" onClick={() => setLines(null)} aria-label="Close">
                ✕
              </button>
            )}
          </header>
          <pre ref={logRef}>{lines.join('\n') || 'Starting…'}</pre>
        </div>
      )}
    </>
  );
}
