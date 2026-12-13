/**
 * The proposed rota as a timeline: one row per person, one bar per shift, across the
 * room's day. Shifts the planner moved or added are in the accent colour, with the usual
 * shift ghosted behind them; a shift it stood down stays as a dashed ghost. When a
 * manager keeps the usual shift, the bar goes back to where it was.
 */
import { ESA } from "../core/bc.js";
import type { TomorrowResponse } from "../core/responses.js";
import { Chip } from "../ui/Chip";
import { delay, vars } from "../ui/motion";
import { formatDollars, hhmm, roleLabel } from "./format";

type Site = TomorrowResponse["sites"][number];
type Change = Site["changes"][number];

export interface RotaRow {
  who: string;
  role: string;
  start: number;
  end: number;
  mealBreak: boolean;
  costCents: number | null;
  borrowed: string | null;
  state: "rota" | "moved" | "add" | "dropped";
  /** Where the shift was before the planner moved it, drawn as a ghost. */
  was: { start: number; end: number } | null;
}

/** What the rota looks like once the changes a manager kept back are taken out again. */
export function rotaRows(site: Site, off: Readonly<Record<string, unknown>>): RotaRow[] {
  const byWho = new Map<string, Change>(site.changes.map((c) => [c.who, c]));
  const rows: RotaRow[] = [];
  for (const s of site.shifts) {
    const c = byWho.get(s.who);
    const kept = c ? Boolean(off[c.id]) : false;
    if (c?.type === "add" && kept) continue;
    const base = { who: s.who, role: s.role, mealBreak: s.mealBreak, borrowed: s.borrowed };
    if (c && (c.type === "later" || c.type === "earlier") && c.from) {
      rows.push(
        kept
          ? {
              ...base,
              start: c.from.start,
              end: c.from.end,
              costCents: null,
              state: "rota",
              was: null,
              mealBreak: c.from.end - c.from.start > ESA.mealBreakAfterMin,
            }
          : { ...base, start: s.start, end: s.end, costCents: s.costCents, state: "moved", was: c.from },
      );
      continue;
    }
    rows.push({
      ...base,
      start: s.start,
      end: s.end,
      costCents: s.costCents,
      state: c?.type === "add" ? "add" : "rota",
      was: null,
    });
  }
  for (const c of site.changes) {
    if (c.type !== "drop" || !c.from) continue;
    const kept = Boolean(off[c.id]);
    rows.push({
      who: c.who,
      role: c.role,
      start: c.from.start,
      end: c.from.end,
      mealBreak: c.from.end - c.from.start > ESA.mealBreakAfterMin,
      costCents: null,
      borrowed: c.borrowed,
      state: kept ? "rota" : "dropped",
      was: null,
    });
  }
  return rows.sort((a, b) => a.start - b.start || a.end - b.end || a.who.localeCompare(b.who));
}

const STATE_LABEL: Record<RotaRow["state"], string | null> = {
  rota: null,
  moved: "moved",
  add: "added",
  dropped: "stood down",
};

export function Rota({
  site,
  off,
  names,
}: {
  site: Site;
  off: Readonly<Record<string, unknown>>;
  names: Record<string, string>;
}) {
  const rows = rotaRows(site, off);
  if (!rows.length) return null;
  const from =
    Math.floor(
      Math.min(...rows.map((r) => r.start), ...rows.map((r) => r.was?.start ?? Number.POSITIVE_INFINITY)) / 60,
    ) * 60;
  const to = Math.ceil(Math.max(...rows.map((r) => r.end), ...rows.map((r) => r.was?.end ?? 0)) / 60) * 60;
  const span = Math.max(60, to - from);
  const pct = (m: number) => `${(((m - from) / span) * 100).toFixed(3)}%`;
  const hours = Array.from({ length: Math.floor(span / 60) + 1 }, (_, k) => from + k * 60);

  return (
    <div className="gantt" data-testid="rota">
      <div className="gantt-axis" aria-hidden="true">
        <span className="gantt-who" />
        <span className="gantt-track">
          {hours.map((h, k) =>
            k % 2 === 0 || span <= 600 ? (
              <span key={h} className="gantt-tick num" style={{ left: pct(h) }}>
                {hhmm(h).slice(0, 2)}
              </span>
            ) : null,
          )}
        </span>
      </div>
      <ol className="gantt-rows" aria-label={`Proposed rota for ${site.name}`}>
        {rows.map((r, i) => {
          const label = STATE_LABEL[r.state];
          return (
            <li
              key={`${r.who}-${r.start}`}
              className="gantt-row fade-up"
              style={delay(Math.min(i, 14) * 25)}
              data-state={r.state}
            >
              <span className="gantt-who">
                <span className="block truncate font-medium">{r.who}</span>
                <span className="block truncate text-[11.5px] text-muted">
                  {roleLabel(r.role)}
                  {r.borrowed ? `, from ${names[r.borrowed] ?? r.borrowed}` : ""}
                </span>
              </span>
              <span className="gantt-track" aria-hidden="true">
                {hours.map((h) => (
                  <span key={h} className="gantt-grid" style={{ left: pct(h) }} aria-hidden="true" />
                ))}
                {r.was ? (
                  <span
                    className="gantt-bar ghost"
                    style={{ left: pct(r.was.start), width: pct(from + r.was.end - r.was.start) }}
                    aria-hidden="true"
                  />
                ) : null}
                <span
                  className="gantt-bar"
                  data-state={r.state}
                  style={{
                    left: pct(r.start),
                    width: pct(from + r.end - r.start),
                    ...vars({ "--d": `${120 + Math.min(i, 14) * 25}ms` }),
                  }}
                  title={`${r.who}: ${hhmm(r.start)} to ${hhmm(r.end)}`}
                >
                  <span className="gantt-time num">
                    {hhmm(r.start)} to {hhmm(r.end)}
                  </span>
                  {r.mealBreak ? <span className="gantt-break" /> : null}
                </span>
              </span>
              <span className="sr-only">
                {hhmm(r.start)} to {hhmm(r.end)}
                {r.mealBreak ? ", with a 30 minute unpaid meal break" : ""}
                {label ? `, ${label}` : ""}
              </span>
              <span className="gantt-meta">
                {label ? <Chip tone={r.state === "dropped" ? "neutral" : "accent"}>{label}</Chip> : null}
                {r.costCents != null && r.state !== "dropped" ? (
                  <span className="num text-[12px] text-muted">{formatDollars(r.costCents)}</span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
