import { useEffect, useRef } from 'react';

type Option = { value: string; label: string; color?: string };

/** Checkbox dropdown. An empty selection means "all". */
export function MultiSelect({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: Option[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  // Close when clicking outside.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  const summary =
    selected.length === 0
      ? `All ${label.toLowerCase()}`
      : selected.length === 1
        ? (options.find((o) => o.value === selected[0])?.label ?? selected[0])
        : `${selected.length} ${label.toLowerCase()}`;

  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  return (
    <details className="multi" ref={ref}>
      <summary className="control">
        {summary} <span className="muted">▾</span>
      </summary>
      <div className="multi-menu">
        {options.map((o) => (
          <label key={o.value}>
            <input
              type="checkbox"
              checked={selected.includes(o.value)}
              onChange={() => toggle(o.value)}
            />
            {o.color && <span className="swatch" style={{ background: o.color }} />}
            {o.label}
          </label>
        ))}
        {selected.length > 0 && (
          <button className="btn ghost clear" onClick={() => onChange([])}>
            Clear
          </button>
        )}
      </div>
    </details>
  );
}
