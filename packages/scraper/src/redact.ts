// Masks long digit runs (account / card numbers) down to their last 4 digits before anything hits disk.
const LONG_NUMBER = /\b\d(?:[ -]?[\d*•xX]){6,}\b/g;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function redactText(text: string): string {
  return text.replace(LONG_NUMBER, (m) =>
    ISO_DATE.test(m) ? m : `••••${m.replace(/\D/g, '').slice(-4)}`,
  );
}

/** Redacts string values only; numbers (amounts, epoch timestamps) are left intact. */
export function redactJson(value: unknown): unknown {
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) return value.map(redactJson);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactJson(v)]));
  }
  return value;
}
