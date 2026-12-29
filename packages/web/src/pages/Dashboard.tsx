import { useMemo } from 'react';
import { withPaybacks, type BalanceItem, type Transaction } from '@moneytracker/shared';
import { BalanceTiles } from '../components/BalanceTiles.tsx';
import { BudgetPanel } from '../components/BudgetPanel.tsx';
import { CategoryChart } from '../components/CategoryChart.tsx';
import { SummaryTiles } from '../components/SummaryTiles.tsx';
import { TopMerchants } from '../components/TopMerchants.tsx';
import { TransactionsTable } from '../components/TransactionsTable.tsx';
import { WeeklyChart } from '../components/WeeklyChart.tsx';
import { addDays, monthOf, previousRange, toIso } from '../lib/dates.ts';
import { applyFilters, matchesDimensions, rangeOf, type Filters } from '../filters.ts';
import type { Data } from '../useData.ts';

export function Dashboard({
  data,
  filters,
  onFilters,
  onOverride,
  onNote,
  onCreateRule,
  onLink,
  onSaveBalanceItems,
}: {
  data: Data;
  filters: Filters;
  onFilters: (f: Filters) => void;
  onOverride: (t: Transaction, category: string | null) => void;
  onNote: (t: Transaction, note: string | null) => void;
  onCreateRule: (t: Transaction) => void;
  onLink: (t: Transaction) => void;
  onSaveBalanceItems: (items: BalanceItem[]) => Promise<void>;
}) {
  const { rules, config } = data;
  // Expenses reduced by linked paybacks, so every total shows only your share.
  const transactions = useMemo(() => withPaybacks(data.transactions), [data.transactions]);
  const range = useMemo(() => rangeOf(filters), [filters]);

  const current = useMemo(
    () => applyFilters(transactions, filters, range),
    [transactions, filters, range],
  );
  const previous = useMemo(() => {
    const prev = previousRange(range);
    return prev ? applyFilters(transactions, filters, prev) : null;
  }, [transactions, filters, range]);
  const dimensionOnly = useMemo(
    () => transactions.filter((t) => matchesDimensions(t, filters)),
    [transactions, filters],
  );

  // Budgets are monthly: the month picked in the filter, else the month the range ends in.
  const budgetMonth = monthOf(range) ?? (range.to ?? toIso(new Date())).slice(0, 7);

  const toggleCategory = (name: string) =>
    onFilters({
      ...filters,
      categories: filters.categories.includes(name)
        ? filters.categories.filter((c) => c !== name)
        : [...filters.categories, name],
    });

  return (
    <main className="dashboard">
      <TransactionsTable
        transactions={current}
        all={transactions}
        rules={rules}
        config={config}
        onOverride={onOverride}
        onNote={onNote}
        onCreateRule={onCreateRule}
        onLink={onLink}
      />
      <div className="charts">
        <BalanceTiles balances={data.balances} config={config} onSaveItems={onSaveBalanceItems} />
        <SummaryTiles current={current} previous={previous} rules={rules} />
        <BudgetPanel
          transactions={transactions}
          rules={rules}
          month={budgetMonth}
          selected={filters.categories}
          onToggle={toggleCategory}
        />
        <CategoryChart
          transactions={current}
          rules={rules}
          selected={filters.categories}
          onToggle={toggleCategory}
        />
        <WeeklyChart
          transactions={dimensionOnly}
          rules={rules}
          endDate={range.to ?? toIso(new Date())}
          onPickWeek={(week) =>
            onFilters({
              ...filters,
              preset: 'custom',
              custom: { from: week, to: addDays(week, 6) },
            })
          }
        />
        <TopMerchants transactions={current} rules={rules} />
      </div>
    </main>
  );
}
