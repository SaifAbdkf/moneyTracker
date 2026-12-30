// Daily CAD exchange rates from the Bank of Canada Valet API (public, no key).
// Weekends and holidays have no observation, so a date uses the latest rate on or before it.

const VALET = 'https://www.bankofcanada.ca/valet/observations';
const LOOKBACK_DAYS = 10; // covers long weekends like Christmas

type ValetResponse = { observations: ({ d: string } & Record<string, { v: string } | string>)[] };

/** Rate lookup (CAD per 1 `currency`) covering `from`…`to`. */
export async function cadRates(
  currency: string,
  from: string,
  to: string,
): Promise<(date: string) => number> {
  if (currency === 'CAD') return () => 1;
  const series = `FX${currency}CAD`;
  const start = new Date(`${from}T12:00:00`);
  start.setDate(start.getDate() - LOOKBACK_DAYS);
  const url = `${VALET}/${series}/json?start_date=${start.toLocaleDateString('en-CA')}&end_date=${to}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Bank of Canada ${series} → HTTP ${res.status}`);
  const body = (await res.json()) as ValetResponse;
  const points = body.observations
    .map((o) => ({ date: o.d, rate: Number((o[series] as { v: string } | undefined)?.v) }))
    .filter((p) => p.rate > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!points.length) throw new Error(`Bank of Canada has no ${series} rates for ${from}…${to}`);

  return (date) => {
    let point: (typeof points)[number] | undefined;
    for (const p of points) if (p.date <= date) point = p;
    if (!point) throw new Error(`No ${series} rate on or before ${date}`);
    return point.rate;
  };
}
