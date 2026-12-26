// npm run recategorize — re-applies rules.json to every stored transaction (overrides are kept).
import { effectiveCategory, recategorize, validateRules } from '@moneytracker/shared';
import {
  FILES,
  backupTransactions,
  loadRules,
  loadTransactions,
  writeJsonAtomic,
} from '@moneytracker/shared/store';

async function main() {
  const [rules, transactions] = await Promise.all([loadRules(), loadTransactions()]);
  const errors = validateRules(rules);
  if (errors.length) throw new Error(`rules.json is invalid:\n  ${errors.join('\n  ')}`);

  const updated = recategorize(transactions, rules);
  const changed = updated.filter((t, i) => t.category !== transactions[i]!.category).length;
  if (changed) {
    await backupTransactions();
    await writeJsonAtomic(FILES.transactions, updated);
  }

  const counts = new Map<string, number>();
  for (const t of updated)
    counts.set(effectiveCategory(t), (counts.get(effectiveCategory(t)) ?? 0) + 1);
  console.log(`✓ ${changed} of ${updated.length} transactions changed category`);
  for (const [name, n] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${name}: ${n}`);
}

main().catch((err) => {
  console.error('✗', err instanceof Error ? err.message : err);
  process.exit(1);
});
