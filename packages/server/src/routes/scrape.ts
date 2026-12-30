import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { Router } from 'express';
import { scrapingEnabled } from '@moneytracker/shared';
import { ROOT, isLockHeld, loadConfig, loadState } from '@moneytracker/shared/store';

type Run = { startedAt: string; lines: string[]; exitCode: number | null };

/** The one scrape this server may have running, plus the output of the latest run. */
class ScrapeRunner extends EventEmitter {
  current: Run | null = null;
  running = false;

  start() {
    this.running = true;
    this.current = { startedAt: new Date().toISOString(), lines: [], exitCode: null };
    const run = this.current;
    const child = spawn('npm', ['run', '--silent', 'scrape'], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'], // no stdin → scraper waits for the browser, not for Enter
    });

    const onData = (chunk: Buffer) => {
      for (const line of chunk.toString().split('\n')) {
        if (!line.trim()) continue;
        run.lines.push(line);
        this.emit('line', line);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('close', (code) => {
      run.exitCode = code ?? 1;
      this.running = false;
      this.emit('end', run.exitCode);
    });
  }
}

const runner = new ScrapeRunner();

export const status = Router();
export const scrape = Router();

// GET /api/status
status.get('/', async (_req, res) => {
  const state = await loadState();
  res.json({
    lastSuccessfulSync: state.lastSuccessfulSync ?? null,
    scraping: runner.running || (await isLockHeld()),
    // Set when MONEYTRACKER_ROOT points somewhere else (sandbox, tests): the UI shows a badge.
    dataRoot: process.env.MONEYTRACKER_ROOT ? ROOT : null,
  });
});

// POST /api/scrape — 403 if scraping is turned off; 409 if one is already running (here or CLI)
scrape.post('/', async (_req, res) => {
  if (!scrapingEnabled(await loadConfig())) {
    res.status(403).json({ error: 'Scraping is turned off in Settings' });
    return;
  }
  const locked = await isLockHeld();
  // Re-check after the await: another request may have started a run meanwhile.
  if (runner.running || locked) {
    res.status(409).json({ error: 'A scrape is already running' });
    return;
  }
  runner.start();
  res.status(202).json({ startedAt: runner.current!.startedAt });
});

// GET /api/scrape/events — SSE: replays the current/latest run's lines, then streams new ones.
scrape.get('/events', (req, res) => {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  const send = (event: string, data: unknown) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const run = runner.current;
  for (const line of run?.lines ?? []) send('line', line);
  if (!runner.running) {
    send('end', { exitCode: run?.exitCode ?? null });
    res.end();
    return;
  }

  const onLine = (line: string) => send('line', line);
  const onEnd = (exitCode: number) => {
    send('end', { exitCode });
    res.end();
  };
  runner.on('line', onLine);
  runner.once('end', onEnd);
  req.on('close', () => {
    runner.off('line', onLine);
    runner.off('end', onEnd);
  });
});
