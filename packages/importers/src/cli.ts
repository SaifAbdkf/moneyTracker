// npm run import -- <file> --parser <id> [--account 1234] [--dry-run]
// Imports a bank statement file into data/transactions.json. Re-importing is safe.
import fs from 'node:fs/promises';
import { PARSERS } from './parsers/index.ts';
import { importStatement } from './import.ts';

function parseArgs(argv: string[]) {
  const value = (flag: string) => {
    const i = argv.indexOf(flag);
    return i === -1 ? undefined : argv[i + 1];
  };
  const flagsWithValue = new Set(['--parser', '--account']);
  const file = argv.find((a, i) => !a.startsWith('--') && !flagsWithValue.has(argv[i - 1] ?? ''));
  const ids = PARSERS.map((p) => p.id).join('|');
  if (!file) throw new Error(`Usage: npm run import -- <file> --parser ${ids} [--account 1234]`);
  const parser = value('--parser');
  if (!parser) throw new Error(`Pass --parser ${ids}`);
  return { file, parser, accountId: value('--account'), dryRun: argv.includes('--dry-run') };
}

async function main() {
  const { file, ...opts } = parseArgs(process.argv.slice(2));
  const r = await importStatement({ ...opts, data: new Uint8Array(await fs.readFile(file)) });
  const period = r.period ? ` (${r.period.from} → ${r.period.to})` : '';
  console.log(`${opts.dryRun ? '· Dry run' : '✓'} ${r.accountName} ••${r.accountId}${period}`);
  console.log(
    `  ${r.rows} rows in file: ${r.added} new, ${r.alreadyImported} already imported, ` +
      `${r.duplicates} already present from another source`,
  );
  if (r.newAccount) {
    const verb = opts.dryRun ? 'would be added' : 'added';
    console.log(`  + Account ••${r.accountId} ${verb} to config.json`);
  }
  for (const t of r.sample) {
    console.log(`  ${t.date}  ${(t.amountCents / 100).toFixed(2).padStart(10)}  ${t.description}`);
  }
}

main().catch((err) => {
  console.error('✗', err instanceof Error ? err.message : err);
  process.exit(1);
});
