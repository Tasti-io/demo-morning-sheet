/**
 * The sheet: yesterday from the point of sale, every site against its own normal, and
 * underneath it what sixteen weeks of supplier invoices say about cost. Every figure is
 * the server's; this file only lays them out.
 */
import type { Finding } from "../core/invoices/drift.js";
import type { CostsResponse, SheetResponse } from "../core/responses.js";
import { Card, Stat } from "../ui/Card";
import { Chip, Dot, type Tone } from "../ui/Chip";
import { Count } from "../ui/Money";
import { delay, vars } from "../ui/motion";
import { Skeleton } from "../ui/Skeleton";
import { useCountUp } from "../ui/use-count-up";
import { fetchCosts, fetchSheet } from "./api";
import { Failed, Head, Headline, LinkButton, Notice } from "./bits";
import { cap, dayDate, formatCents, formatDollars, formatPct, list, signed } from "./format";
import { useData } from "./use-data";

type SheetSite = SheetResponse["sites"][number];

/** A dollar figure that counts up to its value, whole dollars. */
function Dollars({ cents }: { cents: number }) {
  return <span className="num">{formatDollars(useCountUp(cents))}</span>;
}

function Pct({ value }: { value: number }) {
  return <span className="num">{formatPct(useCountUp(value))}</span>;
}

const siteTone = (s: SheetSite): Tone =>
  s.exceptions.some((e) => e.level === "down") ? "crit" : s.exceptions.length ? "warn" : "ok";

/** How far yesterday sat from this site's own median, as a bar either side of a centre line. */
function VsNormal({ value }: { value: number }) {
  const w = Math.min(1, Math.abs(value) / 0.4);
  const tone =
    value <= -0.18 ? "var(--crit)" : value >= 0.22 ? "var(--ok)" : "color-mix(in srgb, var(--muted) 55%, transparent)";
  return (
    <span className="flex items-center gap-2" title="Against this site's own median for the weekday">
      <span className="vs-track" aria-hidden="true">
        <span
          className={value < 0 ? "vs-bar left" : "vs-bar right"}
          style={vars({ "--w": w.toFixed(3), "--c": tone })}
        />
      </span>
      <span className="num text-[12.5px] text-muted">{signed(value * 100)}%</span>
    </span>
  );
}

function SiteCard({ s, i }: { s: SheetSite; i: number }) {
  const tone = siteTone(s);
  return (
    <Card className="fade-up flex flex-col gap-3 p-4 sm:p-5" style={delay(120 + i * 60)} data-testid="site-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-[17px] font-bold">
            <Dot tone={tone} pulse={tone === "crit"} /> {s.name}
          </h3>
          <p className="mt-0.5 text-[12.5px] text-muted">{s.format}</p>
        </div>
        <span className="num shrink-0 text-[12px] text-muted">last sale {s.lastSale ?? "none"}</span>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Net sales" value={<Dollars cents={s.netSales} />} />
        <Stat label="Orders" value={<Count value={s.orders} />} />
        <Stat
          label="Labour"
          value={s.hasLabour ? <Pct value={s.labourPct} /> : <span className="text-muted">n/a</span>}
          note={s.hasLabour ? undefined : "no shift data"}
        />
      </div>
      <VsNormal value={s.vsNormal} />
      <ul className="flex flex-col gap-1.5 border-t border-line pt-3 text-[13.5px]">
        {s.exceptions.length ? (
          s.exceptions.map((e) => (
            <li key={e.rule} className="flex items-start gap-2">
              <span className="mt-[6px]">
                <Dot tone={e.level === "down" ? "crit" : e.level === "up" ? "ok" : "warn"} />
              </span>
              {cap(e.text)}
            </li>
          ))
        ) : (
          <li className="flex items-center gap-2 text-muted">
            <Dot tone="ok" /> Inside its normal range
          </li>
        )}
      </ul>
    </Card>
  );
}

function SheetSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Building the sheet" data-testid="sheet-skeleton">
      <Skeleton className="h-7 w-72" />
      <Skeleton className="mt-4 h-5 w-[min(560px,90%)]" />
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((k) => (
          <Skeleton key={k} className="h-[92px]" />
        ))}
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {[0, 1, 2, 3].map((k) => (
          <Skeleton key={k} className="h-[210px] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function Sheet({ d, costs }: { d: SheetResponse; costs: CostsResponse | null }) {
  const attention = d.needsAttention;
  const net = costs?.totals.monthlyNetCents ?? null;
  return (
    <section aria-labelledby="sheet-title" data-testid="sheet">
      {d.notice ? <Notice>{d.notice}</Notice> : null}
      <Head
        title={
          <span id="sheet-title">
            {d.group} &middot; {d.weekday}
          </span>
        }
        stamp={`${d.forDate} · ${d.sourceLabel}`}
      />
      {attention.length ? (
        <Headline
          tone="crit"
          lead={attention.length === 1 ? "One site needs a look:" : `${attention.length} sites need a look:`}
        >
          {list(attention)}. Everything else traded inside its own normal range.
        </Headline>
      ) : (
        <Headline tone="ok" lead="Nothing needs you this morning.">
          All {d.sites.length} sites traded inside their own normal range.
        </Headline>
      )}

      <div
        className="fade-up mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line shadow-[0_0_0_1px_var(--line)] lg:grid-cols-4"
        style={delay(60)}
        data-testid="kpis"
      >
        <Stat
          className="bg-surface p-4 sm:p-5"
          label="Net sales"
          value={<Dollars cents={d.totals.netSales} />}
          note={`${d.totals.orders} orders · ${formatCents(Math.round(d.totals.avgTicket))} average`}
        />
        <Stat
          className="bg-surface p-4 sm:p-5"
          label="Labour"
          value={<Pct value={d.totals.labourPct} />}
          note="of net sales, across the group"
        />
        <Stat
          className="bg-surface p-4 sm:p-5"
          label="Food cost drift"
          value={net == null ? <span className="text-muted">...</span> : <Dollars cents={Math.abs(net)} />}
          note={
            net == null ? (
              "reading the invoices"
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <Dot tone={net > 0 ? "crit" : "ok"} /> a month {net > 0 ? "against you" : "in your favour"}
              </span>
            )
          }
        />
        <Stat
          className="bg-surface p-4 sm:p-5"
          label="Voids"
          value={<Count value={d.totals.voids} />}
          note="across the group, yesterday"
        />
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {d.sites.map((s, i) => (
          <SiteCard key={s.id} s={s} i={i} />
        ))}
      </div>
    </section>
  );
}

/**
 * A trend line, not a chart. It shows that the claim beside it comes from a run of
 * deliveries rather than one bad week: a dot on the latest point and nothing else.
 */
function Spark({ points, tone }: { points: { unitCostCents: number }[] | undefined; tone: Tone }) {
  if (!points || points.length < 3) return null;
  const vals = points.map((p) => p.unitCostCents);
  const min = Math.min(...vals);
  const range = Math.max(...vals) - min || 1;
  const w = 88;
  const h = 24;
  const xy = vals.map((v, i) => [(i / (vals.length - 1)) * w, 2 + (h - 4) - ((v - min) / range) * (h - 4)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = xy.at(-1) ?? [0, 0];
  const colour = tone === "ok" ? "var(--ok)" : "var(--crit)";
  return (
    <svg width={w + 4} height={h} viewBox={`-1 0 ${w + 4} ${h}`} aria-hidden="true" className="spark shrink-0">
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={colour} opacity="0.08" />
      <path
        d={line}
        fill="none"
        stroke={colour}
        strokeWidth="1.5"
        strokeLinejoin="round"
        pathLength={1}
        className="spark-line"
      />
      <circle cx={last[0]} cy={last[1]} r="2.4" fill={colour} />
    </svg>
  );
}

const per = (cents: number, unit: string) => `${formatCents(Math.round(cents))}/${unit}`;

function FindingCard({ f, series, i }: { f: Finding; series: CostsResponse["series"][string] | undefined; i: number }) {
  const up = f.level === "up";
  const tone: Tone = up ? "ok" : "crit";
  return (
    <Card className="fade-up p-4 sm:p-5" style={delay(80 + i * 60)} data-testid="finding">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <Dot tone={tone} />
          <h4 className="font-semibold">{f.label}</h4>
          <Chip tone={tone}>
            {f.kind === "spread"
              ? `${f.deltaPct.toFixed(1)}% apart`
              : `${f.deltaPct > 0 ? "+" : ""}${f.deltaPct.toFixed(1)}%`}
          </Chip>
          {f.kind === "spread" ? null : <Spark points={series} tone={tone} />}
        </div>
        <span className={`num text-[20px] font-semibold ${up ? "text-ok" : "text-crit"}`}>
          {formatDollars(Math.abs(f.monthlyImpactCents))}
          <span className="text-[13px] font-medium">/mo{up ? " back" : ""}</span>
        </span>
      </div>
      {f.kind === "spread" ? (
        <>
          <p className="mt-2 text-[14px] leading-[1.6] text-muted">
            Same item, two suppliers, same four weeks.{" "}
            <b className="text-fg">
              {f.cheap.supplier} {per(f.cheap.unitCostCents, f.baseLabel)}
            </b>
            ,{" "}
            <b className="text-fg">
              {f.dear.supplier} {per(f.dear.unitCostCents, f.baseLabel)}
            </b>
            . The figure on the right is what the higher price costs a month at the volume actually bought from them.
          </p>
          <p className="num mt-2 text-[12px] text-muted">volume-weighted per supplier over the last 28 days</p>
        </>
      ) : (
        <>
          <p className="mt-2 text-[14px] leading-[1.6] text-muted">
            <b className="text-fg">{per(f.wasCents, f.baseLabel)}</b> then,{" "}
            <b className="text-fg">{per(f.nowCents, f.baseLabel)}</b> now, weighted by the quantity actually delivered.{" "}
            {up
              ? "That is money back at the current volume."
              : "That is what the difference costs a month at the current volume."}
          </p>
          <p className="num mt-2 text-[12px] text-muted">
            {f.evidence.from.supplier} {f.evidence.from.invoice} on {dayDate(f.evidence.from.date)} to{" "}
            {f.evidence.to.supplier} {f.evidence.to.invoice} on {dayDate(f.evidence.to.date)} ·{" "}
            {f.evidence.recentInvoices} deliveries in the last 28 days
          </p>
          {f.menu ? (
            <p
              className="mt-3 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13.5px] leading-[1.6]"
              data-testid="menu-lag"
            >
              <b>{f.menu.item}</b> has been <b>{formatCents(f.menu.priceCents)}</b> since {dayDate(f.menu.priceSetOn)},{" "}
              {f.menu.daysStale} days. The {(f.label.split(",")[0] ?? f.label).toLowerCase()} in one serve now costs{" "}
              <b>{formatCents(Math.round(f.menu.costNowCents))}</b> against{" "}
              {formatCents(Math.round(f.menu.costWasCents))}, so <b>{f.menu.addedCostCents.toFixed(1)}&cent;</b> more
              per plate before anything else on it moved.
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}

const REVIEW_TEXT: Record<CostsResponse["review"][number]["kind"], (n: number) => string> = {
  unmatched: (n) => `${n} description${n === 1 ? "" : "s"} never seen before`,
  "no-pack-printed": (n) => `${n} line${n === 1 ? "" : "s"} with no pack size printed`,
  "unreadable-pack": (n) => `${n} pack size${n === 1 ? "" : "s"} nobody could read`,
  "does-not-reconcile": (n) => `${n} invoice${n === 1 ? "" : "s"} whose lines do not add up to its own total`,
};

function Costs({ d }: { d: CostsResponse }) {
  const net = d.totals.monthlyNetCents;
  const kinds = new Map<CostsResponse["review"][number]["kind"], number>();
  for (const r of d.review) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1);

  return (
    <section aria-labelledby="costs-title" className="mt-10" data-testid="costs">
      <Head
        title={<span id="costs-title">What the invoices say</span>}
        stamp={`${d.totals.invoicesRead} invoices · ${d.totals.linesPriced} lines priced · ${d.sourceLabel}`}
      />
      {d.findings.length ? (
        <Headline
          tone={net > 0 ? "crit" : "ok"}
          lead={`${formatDollars(Math.abs(net))} a month ${net > 0 ? "against you" : "in your favour"},`}
        >
          net, comparing the last four weeks with six to sixteen weeks ago.
        </Headline>
      ) : (
        <Headline tone="ok" lead="No cost moved enough to be worth your morning." />
      )}
      <div className="mt-4 flex flex-col gap-3">
        {d.findings.map((f, i) => (
          <FindingCard key={`${f.itemId}-${f.kind}`} f={f} series={d.series[f.itemId]} i={i} />
        ))}
      </div>
      {kinds.size ? (
        <div className="fade-up mt-4 rounded-2xl p-4 shadow-[0_0_0_1px_var(--line)] sm:p-5" data-testid="review">
          <p className="text-[14px] font-semibold">Held back for a person</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-[13.5px]">
            {[...kinds].map(([kind, n]) => (
              <li key={kind} className="flex items-center gap-2">
                <Dot tone="warn" /> {cap(REVIEW_TEXT[kind](n))}
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-[13px] leading-[1.6] text-muted">
            These are kept out of the numbers above rather than guessed at, because a price history that quietly
            absorbed them would be wrong in a way nobody could see.
          </p>
        </div>
      ) : null}
    </section>
  );
}

function CostsSkeleton() {
  return (
    <div className="mt-10" role="status" aria-busy="true" aria-label="Reading the invoices">
      <Skeleton className="h-7 w-64" />
      <Skeleton className="mt-4 h-5 w-[min(480px,85%)]" />
      {[0, 1, 2].map((k) => (
        <Skeleton key={k} className="mt-3 h-[120px] rounded-2xl" />
      ))}
    </div>
  );
}

export function SheetTab({ onHow }: { onHow: () => void }) {
  const sheet = useData("sheet", fetchSheet).now;
  const costs = useData("costs", fetchCosts).now;
  const costsData = costs.state === "ready" ? costs.data : null;

  return (
    <div>
      {sheet.state === "loading" ? <SheetSkeleton /> : null}
      {sheet.state === "failed" ? <Failed what="The sheet" error={sheet.error} /> : null}
      {sheet.state === "ready" ? <Sheet d={sheet.data} costs={costsData} /> : null}

      {costs.state === "loading" ? <CostsSkeleton /> : null}
      {costs.state === "failed" ? (
        <div className="mt-10">
          <Failed what="The invoice read" error={costs.error} />
        </div>
      ) : null}
      {costs.state === "ready" ? <Costs d={costs.data} /> : null}

      <p className="mt-8 text-[13.5px] text-muted">
        The numbers are invented and the group is fictional. The machinery that produces them is not.{" "}
        <LinkButton onClick={onHow}>How this works</LinkButton>
      </p>
    </div>
  );
}
