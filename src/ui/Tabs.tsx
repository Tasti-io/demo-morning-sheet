import { type KeyboardEvent, useRef } from "react";

export interface TabItem<K extends string> {
  key: K;
  label: string;
  note?: string;
}

/**
 * A segmented tab list, keyboard operable the way the WAI pattern describes: arrows
 * move and select, Home and End jump. The panels are the caller's; each tab points at
 * `panel-<key>` and is labelled `tab-<key>`.
 */
export function Tabs<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly TabItem<K>[];
  value: K;
  onChange: (key: K) => void;
  label: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: KeyboardEvent, i: number) => {
    const last = items.length - 1;
    const to =
      e.key === "ArrowRight"
        ? i === last
          ? 0
          : i + 1
        : e.key === "ArrowLeft"
          ? i === 0
            ? last
            : i - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : -1;
    if (to < 0) return;
    e.preventDefault();
    const next = items[to];
    if (!next) return;
    refs.current[to]?.focus();
    onChange(next.key);
  };

  return (
    <div role="tablist" aria-label={label} className="tabs">
      {items.map((t, i) => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-controls={`panel-${t.key}`}
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.key)}
            onKeyDown={(e) => move(e, i)}
            className="tab"
            data-on={on}
          >
            {t.label}
            {t.note ? <span className="tab-note">{t.note}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
