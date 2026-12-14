/**
 * Tomorrow: a half-hour forecast per room, the usual rota moved toward it under BC's
 * Employment Standards Act, and a manager's approve-or-keep on every change. Approving
 * here sends nothing; it is state in this browser tab. The only thing kept between
 * visits is a count of overrides for the week, in localStorage, and the page works the
 * same when storage is blocked.
 */
import { useEffect, useMemo, useState } from "react";
import { ESA } from "../core/bc.js";
import type { TomorrowResponse } from "../core/responses.js";
import { Button } from "../ui/Button";
import { Card, Stat } from "../ui/Card";
import { Chip, Dot, type Tone } from "../ui/Chip";
import { Check } from "../ui/icons";
import { Count } from "../ui/Money";
import { delay } from "../ui/motion";
import { Skeleton } from "../ui/Skeleton";
import { fetchTomorrow } from "./api";
import { Failed, Head, Headline, LinkButton, Notice } from "./bits";
import { ForecastChart } from "./ForecastChart";
import { dayLong, dayShort, formatDollars, formatPct, hhmm, hours, roleLabel, roleLabels, signed } from "./format";
import { Rota, rotaRows } from "./Rota";
import { useData } from "./use-data";

type Site = TomorrowResponse["sites"][number];
type Change = Site["changes"][number];

export const REASONS = [
  "I know something the forecast does not",
  "an event nearby",
  "we are short that day",
  "the person asked",
  "other",
] as const;
type Reason = (typeof REASONS)[number];
type Off = Record<string, { why: Reason }>;

/* Per-viewer conveniences only. Wrapped, because storage can be blocked or empty in a
   private window, and the page has to work the same without it. */
const store = {
  get(k: string): number {
    try {
      const v = Number(localStorage.getItem(k));
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch {
      return 0;
    }
  },
  set(k: string, v: number) {
    try {
      localStorage.setItem(k, String(v));
    } catch {
      /* storage blocked: the count simply is not kept */
    }
  },
};

/** The ISO week of a date, so the override count resets each Monday. */
export function weekKey(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const year = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week = 1 + Math.round(((d.getTime() - jan4.getTime()) / 864e5 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `tasti-overrides-${year}-W${String(week).padStart(2, "0")}`;
}

const clock = () => new Date().toLocaleTimeString("en-CA", { hour: "2-digit", minute: "2-digit", hour12: false });

/** What a room's rota adds up to once the changes a manager kept back are taken out. */
function adjusted(site: Site, off: Off) {
  const back = site.changes.filter((c) => off[c.id]);
  const min = site.proposed.paidMin - back.reduce((a, c) => a + c.deltaMin, 0);
  const cents = site.proposed.cents - back.reduce((a, c) => a + c.deltaCents, 0);
  return { min, cents, pct: site.forecast.salesCents ? (cents / site.forecast.salesCents) * 100 : 0 };
}

const KIND: Record<Change["type"], { label: string; tone: Tone }> = {
  add: { label: "Add", tone: "accent" },
  later: { label: "Start later", tone: "neutral" },
  earlier: { label: "Finish earlier", tone: "neutral" },
  drop: { label: "Stand down", tone: "neutral" },
};

function ChangeRow({
  c,
  off,
  names,
  onKeep,
  onUndo,
  onWhy,
}: {
  c: Change;
  off: Off[string] | undefined;
  names: Record<string, string>;
  onKeep: () => void;
  onUndo: () => void;
  onWhy: (why: Reason) => void;
}) {
  const role = roleLabel(c.role);
  const span = (s: { start: number; end: number } | null) => (s ? `${hhmm(s.start)} to ${hhmm(s.end)}` : "");
  const what =
    c.type === "add" ? (
      <>
        <b>{c.who}</b>, {role}
        {c.borrowed ? ` (usually at ${names[c.borrowed] ?? c.borrowed})` : ""}, {span(c.to)}
      </>
    ) : c.type === "drop" ? (
      <>
        <b>{c.who}</b>, {role}: off for the {span(c.from)} shift
      </>
    ) : (
      <>
        <b>{c.who}</b>, {role}: {span(c.from)} becomes {span(c.to)}
      </>
    );
  const k = KIND[c.type];
  return (
    <li className={`change ${off ? "is-off" : ""}`} data-testid="change" data-id={c.id}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 text-[14.5px] leading-[1.55]">
          <span className="mr-2 inline-block align-[1px]">
            <Chip tone={k.tone}>{k.label}</Chip>
          </span>
          <span className="change-what">{what}</span>{" "}
          <span className="num whitespace-nowrap text-[12.5px] text-muted">{signed(c.deltaMin / 60, 1)} h</span>
        </p>
        {off ? (
          <Button size="sm" variant="ghost" onClick={onUndo}>
            Undo
          </Button>
        ) : (
          <Button size="sm" variant="default" onClick={onKeep} aria-label={`Keep the usual shift for ${c.who}`}>
            Keep usual
          </Button>
        )}
      </div>
      <p className="mt-1 text-[13.5px] leading-[1.6] text-muted">{c.reason}</p>
      {off ? (
        <div className="fade-up mt-2.5 flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[13px]">
          <label className="text-muted" htmlFor={`why-${c.id}`}>
            Kept the usual shift because
          </label>
          <select
            id={`why-${c.id}`}
            value={off.why}
            onChange={(e) => onWhy(e.target.value as Reason)}
            className="rounded-lg bg-surface px-2 py-1 font-medium shadow-[0_0_0_1px_var(--line)]"
          >
            {REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <span className="basis-full text-[12.5px] text-muted">
            In a live build this reason is stored with the change, so a pattern of overrides corrects the forecast
            instead of fighting it.
          </span>
        </div>
      ) : null}
    </li>
  );
}

/** The BC rules, checked on the rota as it stands now, shown as chips. */
function RuleChips({ site, off, stat }: { site: Site; off: Off; stat: string | null }) {
  const rows = rotaRows(site, off).filter((r) => r.state !== "dropped");
  const people = new Set(rows.map((r) => r.who));
  const breaks = rows.filter((r) => r.mealBreak).length;
  const shortest = Math.min(...rows.map((r) => r.end - r.start));
  const ot = site.rules.length;
  const chips: { tone: Tone; text: string; title: string }[] = [
    ot
      ? {
          tone: "warn",
          text: `s.40 overtime in the usual rota (${ot})`,
          title:
            "Daily overtime after 8 paid hours costs 1.5 times. The usual rota already does this; the planner reports it and leaves the fix to the manager.",
        }
      : {
          tone: "ok",
          text: "s.40 no shift past 8 paid hours",
          title: "Employment Standards Act s.40: daily overtime after 8 hours.",
        },
    {
      tone: "ok",
      text: `s.32 meal break on ${breaks} shift${breaks === 1 ? "" : "s"}`,
      title: "A 30 minute meal break after 5 hours, treated as unpaid.",
    },
    {
      tone: shortest >= ESA.minimumPaidMin ? "ok" : "warn",
      text: "s.34 at least 2 paid hours",
      title: "Anyone called in is paid at least 2 hours. The planner never adds a shift shorter than 3.",
    },
    {
      tone: people.size === rows.length ? "ok" : "crit",
      text: "one shift per person",
      title: "Nobody works two shifts on one day, anywhere in the group.",
    },
    site.unfilledUsual.length
      ? {
          tone: "warn",
          text: `${site.unfilledUsual.length} usual shift${site.unfilledUsual.length === 1 ? "" : "s"} nobody can work`,
          title: "The plan never invents a person to fill them.",
        }
      : { tone: "ok", text: "no invented people", title: "Every shift has a real person on it." },
  ];
  if (stat)
    chips.push({
      tone: "warn",
      text: "s.46 holiday pay",
      title: "1.5 times plus an average day's pay on a statutory holiday.",
    });
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="British Columbia rules, checked" data-testid="rules">
      {chips.map((c) => (
        <li key={c.text} title={c.title}>
          <Chip tone={c.tone === "ok" ? "neutral" : c.tone}>
            <Dot tone={c.tone} /> {c.text}
          </Chip>
        </li>
      ))}
    </ul>
  );
}

function SiteCard({
  s,
  d,
  off,
  approved,
  names,
  onKeep,
  onUndo,
  onWhy,
  onApprove,
  i,
}: {
  s: Site;
  d: TomorrowResponse;
  off: Off;
  approved: string | undefined;
  names: Record<string, string>;
  onKeep: (c: Change) => void;
  onUndo: (c: Change) => void;
  onWhy: (c: Change, why: Reason) => void;
  onApprove: () => void;
  i: number;
}) {
  const f = s.forecast;
  const trend = f.rotaOrders ? (f.baselineOrders / f.rotaOrders - 1) * 100 : 0;
  const a = adjusted(s, off);
  const chart = s.chart.map((p) => ({
    ...p,
    after:
      p.before +
      s.changes
        .filter((c) => !off[c.id])
        .flatMap((c) => c.cap)
        .filter((w) => w.from <= p.t && p.t < w.to)
        .reduce((x, w) => x + w.d, 0),
  }));
  const live = s.changes.filter((c) => !off[c.id]).length;

  return (
    <Card className="fade-up p-4 sm:p-6" style={delay(80 + i * 70)} id={`site-${s.id}`} data-testid="tomorrow-site">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-[20px] font-bold">{s.name}</h3>
        <span className="num text-[12px] text-muted">
          {s.format} · open {s.hours[0]} to {s.hours[1]}
        </span>
      </div>
      <p className="mt-2 text-[14.5px] leading-[1.6]">
        Forecast <b className="num">{f.orders} orders</b>, about <b className="num">{formatDollars(f.salesCents)}</b>.
        The usual {d.weekday} rota here is staffed for about <b className="num">{f.rotaOrders}</b>.
      </p>
      <ul className="mt-3 flex flex-wrap gap-1.5 text-[12.5px]">
        <li className="pill" data-up={trend >= 0}>
          <b className="num">{signed(trend)}%</b> last four ordinary {d.weekday}s against what this rota is staffed for
        </li>
        {f.adjustments.map((x) => (
          <li key={x.key} className="pill" data-up={x.factor >= 1} title={x.why}>
            <b className="num">{signed((x.factor - 1) * 100)}%</b> {x.label}: {x.why} (assumed)
          </li>
        ))}
      </ul>

      <div className="mt-4">
        <ForecastChart points={chart} lead={roleLabels(s.lead, 2)} label={`${s.name}, ${dayLong(d.date)}`} />
      </div>

      <div className="mt-5">
        <p className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-muted">
          {s.changes.length ? `${live} of ${s.changes.length} changes proposed` : "Changes"}
        </p>
        {s.changes.length ? (
          <ul className="flex flex-col gap-2">
            {s.changes.map((c) => (
              <ChangeRow
                key={c.id}
                c={c}
                off={off[c.id]}
                names={names}
                onKeep={() => onKeep(c)}
                onUndo={() => onUndo(c)}
                onWhy={(why) => onWhy(c, why)}
              />
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 text-[14px] text-muted">
            <Dot tone="ok" /> The usual {d.weekday} rota fits this room tomorrow. Nothing to change.
          </p>
        )}
      </div>

      {s.gaps.map((g) => (
        <p key={`${g.role}-${g.start}`} className="note mt-3">
          <b>Short at the peak.</b> {g.text}
        </p>
      ))}
      {s.rules.map((r) => (
        <p key={`${r.role}-${r.start}`} className="note mt-3">
          <b>Overtime in the usual rota.</b> {r.text}
        </p>
      ))}
      {s.unfilledUsual.length ? (
        <p className="note mt-3">
          <b>
            Every {d.weekday} this rota asks for {s.unfilledUsual.length} shift{s.unfilledUsual.length === 1 ? "" : "s"}{" "}
            nobody can work:
          </b>{" "}
          {s.unfilledUsual.map((u) => `a ${roleLabel(u.role)} ${hhmm(u.start)} to ${hhmm(u.end)}`).join(", ")}. The room
          employs fewer of them than the rota calls for, so those go unfilled each week. The plan does not invent people
          for them.
        </p>
      ) : null}

      <div className="mt-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-muted">
            The rota, {rotaRows(s, off).length} shifts
          </p>
        </div>
        <RuleChips site={s} off={off} stat={d.stat} />
        <div className="mt-3">
          <Rota site={s} off={off} names={names} />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <span className="text-[13.5px] text-muted" data-testid="site-foot">
          Paid hours <b className="num text-fg">{hours(s.usual.paidMin)}</b> to{" "}
          <b className="num text-fg">{hours(a.min)}</b> · labour <b className="num text-fg">{formatPct(s.usual.pct)}</b>{" "}
          to <b className="num text-fg">{formatPct(a.pct)}</b> of forecast sales
        </span>
        {approved ? (
          <span
            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ok"
            role="status"
            data-testid="approved"
          >
            <Check size={16} /> Approved at {approved}
          </span>
        ) : (
          <Button variant="primary" onClick={onApprove}>
            Approve {s.name}
          </Button>
        )}
      </div>
    </Card>
  );
}

function TomorrowSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Forecasting tomorrow" data-testid="tomorrow-skeleton">
      <Skeleton className="h-7 w-80" />
      <Skeleton className="mt-4 h-5 w-[min(560px,90%)]" />
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((k) => (
          <Skeleton key={k} className="h-[92px]" />
        ))}
      </div>
      <Skeleton className="mt-6 h-[520px] rounded-2xl" />
    </div>
  );
}

function Plan({ d, stale }: { d: TomorrowResponse; stale: boolean }) {
  const [off, setOff] = useState<Off>({});
  const [approved, setApproved] = useState<Record<string, string>>({});
  const key = weekKey(d.today);
  const [overrides, setOverrides] = useState(() => store.get(key));

  // A new day is a new plan: nothing approved, nothing kept back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the planned day changes.
  useEffect(() => {
    setOff({});
    setApproved({});
  }, [d.date]);

  const bump = (n: number) => {
    const next = Math.max(0, store.get(key) + n);
    store.set(key, next);
    setOverrides(next);
  };
  const site = (c: Change) => c.id.split("-")[0] ?? "";
  // Changing the plan means whoever approved that room has approved something else now.
  const unapprove = (id: string) =>
    setApproved((a) => {
      const { [id]: _, ...rest } = a;
      return rest;
    });
  const keep = (c: Change) => {
    setOff((o) => ({ ...o, [c.id]: { why: REASONS[0] } }));
    unapprove(site(c));
    bump(1);
  };
  const undo = (c: Change) => {
    setOff(({ [c.id]: _, ...rest }) => rest);
    unapprove(site(c));
    bump(-1);
  };
  const why = (c: Change, r: Reason) => setOff((o) => ({ ...o, [c.id]: { why: r } }));

  const names = useMemo(() => Object.fromEntries(d.sites.map((s) => [s.id, s.name])), [d.sites]);
  const adj = d.sites.map((s) => adjusted(s, off));
  const usualMin = d.sites.reduce((x, s) => x + s.usual.paidMin, 0);
  const usualCents = d.sites.reduce((x, s) => x + s.usual.cents, 0);
  const propMin = adj.reduce((x, a) => x + a.min, 0);
  const propCents = adj.reduce((x, a) => x + a.cents, 0);
  const sales = d.totals.salesCents;
  const live = d.sites.reduce((x, s) => x + s.changes.filter((c) => !off[c.id]).length, 0);
  const saving = usualCents - propCents;
  const cal = d.sites[0]?.forecast.adjustments.find((a) => a.kind === "calendar");
  const w = d.weather;
  const nApproved = Object.keys(approved).length;
  const all = d.sites.length;

  return (
    <section
      aria-labelledby="tomorrow-title"
      className={stale ? "opacity-60 transition-opacity" : "transition-opacity"}
      data-testid="tomorrow"
    >
      {d.notice ? <Notice>{d.notice}</Notice> : null}
      <Head
        title={<span id="tomorrow-title">Harbour &amp; Co &middot; {dayLong(d.date)}</span>}
        stamp={`plan made ${d.today} · sample data`}
      />
      <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-muted">
        <span>
          Weather:{" "}
          <b className="text-fg">
            {w ? `${w.sky}, ${Math.round(w.tempMaxC)}°C, ${w.precipitationMm.toFixed(1)} mm` : "not available"}
          </b>
          {w ? " (Open-Meteo, live)" : ""}
        </span>
        <span>
          Calendar: <b className="text-fg">{cal ? cal.label : "an ordinary day"}</b>
        </span>
      </p>
      {live ? (
        <Headline tone="warn" lead={`${live} change${live === 1 ? "" : "s"} to the usual ${d.weekday} rota`}>
          across {all} rooms, each with its reason below.{" "}
          {saving > 0 ? (
            <>
              Together they save about <b className="num">{formatDollars(saving)}</b> in wages.
            </>
          ) : saving < 0 ? (
            <>
              Together they add about <b className="num">{formatDollars(-saving)}</b> in wages, to cover rushes the rota
              misses.
            </>
          ) : null}
        </Headline>
      ) : (
        <Headline tone="ok" lead={`The usual ${d.weekday} rota fits tomorrow.`}>
          Nothing to change.
        </Headline>
      )}

      <div
        className="fade-up mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line shadow-[0_0_0_1px_var(--line)] lg:grid-cols-4"
        style={delay(60)}
      >
        <Stat
          className="bg-surface p-4 sm:p-5"
          label="Forecast orders"
          value={<Count value={d.totals.orders} />}
          note="across four rooms"
        />
        <Stat
          className="bg-surface p-4 sm:p-5"
          label="Forecast sales"
          value={formatDollars(sales)}
          note="at each room's usual ticket"
        />
        <Stat
          className="bg-surface p-4 sm:p-5"
          label="Paid hours"
          value={hours(propMin)}
          note={`from ${hours(usualMin)} usual, ${signed((propMin - usualMin) / 60, 1)} h`}
        />
        <Stat
          className="bg-surface p-4 sm:p-5"
          label="Labour of sales"
          value={formatPct(sales ? (propCents / sales) * 100 : 0)}
          note={`from ${formatPct(sales ? (usualCents / sales) * 100 : 0)} on the usual rota`}
        />
      </div>

      {d.stat ? (
        <p className="note mt-4" data-testid="stat-note">
          <b>{d.stat} is a BC statutory holiday.</b> Staff who work it are paid 1.5 times their wage plus an average
          day's pay (Employment Standards Act s.46), so about{" "}
          <b className="num">{formatDollars(d.totals.statPremiumCents)}</b> of tomorrow's labour is that premium and
          every added hour costs roughly two and a half times. That is why the planner wants a much bigger rush before
          it adds anyone, and takes hours away more readily. Eligible staff who are off are still owed an average day's
          pay (s.45), roughly <b className="num">{formatDollars(d.totals.statOffCents)}</b> across the group, which no
          rota can change, so it is kept out of the labour figure above.
        </p>
      ) : null}

      <div className="approve-bar mt-4" data-testid="approve-bar">
        <span className="num text-[12.5px] text-muted">
          Overrides this week: <span data-testid="overrides">{overrides}</span> · approved {nApproved} of {all} rooms
        </span>
        {nApproved === all ? (
          <span className="inline-flex items-start gap-2 text-[14px] font-medium text-ok" role="status">
            <Check size={16} className="mt-[3px] shrink-0" />
            All {all} approved. In a live build the rota now goes to 7shifts or Square Team, and the people whose shifts
            moved get a message. Here nothing is sent.
          </span>
        ) : (
          <Button
            variant="accent"
            onClick={() => setApproved((a) => Object.fromEntries(d.sites.map((s) => [s.id, a[s.id] ?? clock()])))}
          >
            Approve all {all} rooms
          </Button>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-4">
        {d.sites.map((s, i) => (
          <SiteCard
            key={`${d.date}-${s.id}`}
            s={s}
            d={d}
            off={off}
            approved={approved[s.id]}
            names={names}
            onKeep={keep}
            onUndo={undo}
            onWhy={why}
            onApprove={() => setApproved((a) => ({ ...a, [s.id]: clock() }))}
            i={i}
          />
        ))}
      </div>
    </section>
  );
}

export function TomorrowTab({
  day,
  onDay,
  onHow,
}: {
  day: string | null;
  onDay: (day: string) => void;
  onHow: () => void;
}) {
  const { now, stale } = useData(`tomorrow:${day ?? ""}`, (signal) => fetchTomorrow(day, signal));
  const [last, setLast] = useState<TomorrowResponse | null>(null);
  useEffect(() => {
    if (now.state !== "ready") return;
    setLast(now.data);
    // Keep the day in the address, so the link can be shared as it stands.
    if (window.location.hash.startsWith("#tomorrow")) history.replaceState(null, "", `#tomorrow/${now.data.date}`);
  }, [now]);
  const d = now.state === "ready" ? now.data : last;

  return (
    <div>
      {d ? (
        <fieldset className="days">
          <legend className="sr-only">Day to plan</legend>
          {d.days.map((iso) => (
            <button
              key={iso}
              type="button"
              className="day"
              aria-pressed={iso === d.date}
              onClick={() => onDay(iso)}
              data-testid="day"
            >
              <span>{dayShort(iso)}</span>
              {d.dayTags[iso] ? <span className="day-tag">{d.dayTags[iso]}</span> : null}
            </button>
          ))}
        </fieldset>
      ) : null}
      {now.state === "failed" && !d ? <Failed what="The forecast" error={now.error} /> : null}
      {d ? (
        <Plan d={d} stale={stale && now.state !== "ready"} />
      ) : now.state === "loading" ? (
        <TomorrowSkeleton />
      ) : null}
      <p className="mt-8 text-[13.5px] text-muted">
        The weather is real. The rooms, the people and what the weather does to each room are invented, and every
        assumption is labelled where it is used. <LinkButton onClick={onHow}>How the forecast works</LinkButton>
      </p>
    </div>
  );
}
