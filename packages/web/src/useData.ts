import { useCallback, useEffect, useState } from 'react';
import type { Config, Rules, Transaction } from '@moneytracker/shared';
import { api, type Balances, type Status } from './api.ts';

export type Data = {
  transactions: Transaction[];
  rules: Rules;
  config: Config;
  status: Status;
  balances: Balances;
};

export function useData() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [transactions, rules, config, status, balances] = await Promise.all([
        api.transactions(),
        api.rules(),
        api.config(),
        api.status(),
        api.balances(),
      ]);
      setData({ transactions, rules, config, status, balances });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Optimistically swaps in an updated transaction (e.g. after an override). */
  const replaceTransaction = useCallback((t: Transaction) => {
    setData((d) =>
      d ? { ...d, transactions: d.transactions.map((x) => (x.id === t.id ? t : x)) } : d,
    );
  }, []);

  return { data, error, reload, replaceTransaction };
}
