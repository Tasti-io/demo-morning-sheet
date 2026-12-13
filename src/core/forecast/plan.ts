/**
 * The proposal: tomorrow's rota, moved toward tomorrow's demand.
 *
 * It starts from the rota the manager would otherwise copy forward, and changes it only
 * where the forecast says the copy is wrong. That is the whole design. A planner that
 * built a rota from nothing would be easier to write and harder to trust, because every
 * line of it would need checking; one that starts from the manager's own Friday only
 * asks them to check the differences, each with a reason.
 *
 * The productivity it assumes is learned from that same rota: whatever the usual Friday
 * staffs per order is taken as right on average, and people are moved toward the half
 * hours that need them. So the claim is never "you need 3.4 servers", it is "your own
 * Friday puts four servers on at 14:00, and the rush starts at 17:30".
 *
 * Every shift carries a named person from start to finish. A planner that moved
 * anonymous slots and put names on afterwards would say "start Theo later" and then
 * give the new lunch shift to Theo as well.
 */
import { dayKind, ROLES, ROTA, type RoleId, type SiteId, STAFF, type Staff, WAGES } from "../../harbour/index.js";
import { dow, ESA, hhmm, type IsoDate, paidMinutes, shiftCost, statHoliday, weekday } from "../bc.js";
import { SITES } from "../sites.js";
import { type Adjustment, forecast, openingHours, ROTA_BUILT_FOR, SLOT, type Slot, usualCurve } from "./demand.js";
import type { Weather } from "./weather.js";

/** Roles that can be on a rota: everyone but the owner. */
export type RotaRole = Exclude<RoleId, "owner">;

/** Roles whose numbers should follow the trade. The rest are the room's fixed crew. */
const FLEX = new Set<RotaRole>(["server", "host", "runner", "bartender", "barista", "cook"]);

/**
 * How sure the forecast has to be before the rota moves. On a statutory holiday an
 * extra hour costs about two and a half times (s.46: 1.5x for the hours plus an
 * average day's pay), so the planner asks for a much bigger rush before it adds anyone,
 * and takes hours away more readily. That asymmetry is the judgement a manager makes on
 * a holiday, written down.
 */
export const THRESHOLDS = { ordinary: { add: 0.8, cut: -0.7 }, stat: { add: 1.4, cut: -0.45 } } as const;
export const MAX_CHANGES_PER_SITE = 4;
export const MIN_SHIFT = 3 * 60;
const MAX_SHIFT = ESA.dailyOvertimeAfterMin; // never propose daily overtime

const label = (role: RotaRole) => ROLES[role].label.toLowerCase();
const plural = (role: RotaRole, n: number) => `${n} ${label(role)}${n === 1 ? "" : "s"}`;

/** A shift being planned: a person, a role, a start and an end. Mutable while planning. */
interface Working {
  role: RotaRole;
  start: number;
  end: number;
  who: Staff;
  origin: "rota" | "moved" | "add";
}

export type ChangeType = "add" | "later" | "earlier" | "drop";

/** A window where a change moves the chart's proposed line, by `d` orders an hour. */
export interface CapWindow {
  from: number;
  to: number;
  d: number;
}

export interface Change {
  id: string;
  type: ChangeType;
  role: RotaRole;
  who: string;
  /** The room this person usually works at, when it is not this one. */
  borrowed: SiteId | null;
  from: { start: number; end: number } | null;
  to: { start: number; end: number } | null;
  reason: string;
  /** Paid minutes this change adds (positive) or removes (negative). */
  deltaMin: number;
  /** Wages this change adds or removes, priced with the same function as the rota. */
  deltaCents: number;
  /** What it does to the chart's proposed line; empty when it is not the chart's role. */
  cap: CapWindow[];
}

interface Draft extends Omit<Change, "id" | "deltaMin" | "deltaCents" | "cap"> {
  shift: Working;
}

const covers = (s: { start: number; end: number }, t: number) => s.start <= t && t < s.end;
const countAt = (shifts: readonly Working[], role: RotaRole, t: number) =>
  shifts.filter((s) => s.role === role && covers(s, t)).length;
const worksAt = (p: Staff, id: SiteId) => p.site === id || (p.alsoAt ?? []).includes(id);
const smooth = (xs: readonly number[]) =>
  xs.map((_, i) => {
    const w = xs.slice(Math.max(0, i - 1), i + 2);
    return w.reduce((a, x) => a + x, 0) / w.length;
  });
const wage = (role: RotaRole) => WAGES[role];

/** Who is free to take a shift in this role at this room: own people first, then by id. */
function freePerson(role: RotaRole, id: SiteId, busy: ReadonlySet<string>): Staff | undefined {
  return STAFF.filter((p) => p.role === role && worksAt(p, id) && !busy.has(p.id)).sort(
    (a, b) => (a.site === id ? 0 : 1) - (b.site === id ? 0 : 1) || a.id.localeCompare(b.id),
  )[0];
}

/**
 * The usual rota for one room, with a person on every shift that someone can work.
 * One shift per person per day across the whole group, room's own people first, which
 * is how demo-tips fills the same rota. A slot nobody can take stays empty and is
 * reported, never given an invented person.
 */
function staffRota(id: SiteId, iso: IsoDate, busy: Set<string>) {
  const filled: Working[] = [];
  const empty: { role: RotaRole; start: number; end: number }[] = [];
  for (const [role, start, end, count] of ROTA[id][dayKind(dow(iso))]) {
    if (role === "owner") continue;
    for (let k = 0; k < count; k += 1) {
      const who = freePerson(role, id, busy);
      if (who) {
        busy.add(who.id);
        filled.push({ role, start, end, who, origin: "rota" });
      } else empty.push({ role, start, end });
    }
  }
  return { filled, empty };
}

/**
 * Orders per person per half hour, for one role, learned from the rota as it really
 * runs on an ordinary day. The built-for factor is what makes Langley different: its
 * rota was sized for more trade than it does.
 */
function productivity(id: SiteId, iso: IsoDate, rota: readonly Working[], role: RotaRole): number {
  const usual = usualCurve(id, iso);
  const demand = usual.reduce((a, x) => a + x.orders, 0) * ROTA_BUILT_FOR[id];
  const staffSlots = usual.reduce((a, { t }) => a + countAt(rota, role, t), 0);
  return staffSlots ? demand / staffSlots : Number.POSITIVE_INFINITY;
}

function gap(curve: readonly Slot[], shifts: readonly Working[], role: RotaRole, per: number): number[] {
  return smooth(
    curve.map(({ t, orders }) => {
      const on = countAt(shifts, role, t);
      if (!on) return 0; // a role nobody works at this hour is not one to add at this hour
      return Math.max(1, orders / per) - on;
    }),
  );
}

/** Index ranges where `test` holds, inclusive. */
export function runs(values: readonly number[], test: (v: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  let from = -1;
  values.forEach((v, i) => {
    if (test(v) && from < 0) from = i;
    if ((!test(v) || i === values.length - 1) && from >= 0) {
      out.push([from, test(v) ? i : i - 1]);
      from = -1;
    }
  });
  return out;
}

export interface Gap {
  role: RotaRole;
  start: number;
  end: number;
  text: string;
}

/**
 * Changes for one role. Order matters, and it is the order a manager works in: first
 * move the people already on toward the hours that need them, then add someone only
 * where a gap is left AND somebody is free to take it. A shift nobody can work is not
 * a proposal, so that case comes back as a note instead.
 */
function flexRole(
  id: SiteId,
  iso: IsoDate,
  curve: readonly Slot[],
  rota: readonly Working[],
  shifts: Working[],
  role: RotaRole,
  th: { add: number; cut: number },
  busy: Set<string>,
): { changes: Draft[]; gaps: Gap[] } {
  const per = productivity(id, iso, rota, role);
  if (!Number.isFinite(per)) return { changes: [], gaps: [] };
  const ts = curve.map((c) => c.t);
  const ordersAt = (t: number) => curve[ts.indexOf(t)]?.orders ?? 0;
  const [open, close] = openingHours(iso);
  const avgOver = (a: number, b: number) => {
    const w = ts.filter((t) => t >= a && t < b);
    return w.length ? Math.round(w.reduce((x, t) => x + ordersAt(t) * 2, 0) / w.length) : 0;
  };
  const changes: Draft[] = [];
  const gaps: Gap[] = [];

  // 1. Troughs: start someone later, or send them home earlier, where the room is
  // carrying more of this role than the forecast needs. Never below one person on.
  let g = gap(curve, shifts, role, per);
  const gAt = (t: number) => g[ts.indexOf(t)] ?? 0;
  const mine = shifts.filter((s) => s.role === role).sort((x, y) => y.start - x.start);
  for (const s of mine) {
    const span = ts.filter((t) => covers(s, t));
    if (span.length < 2) continue;
    const surplus = (t: number) => gAt(t) <= th.cut && countAt(shifts, role, t) >= 2;

    let lead = 0;
    while (lead < span.length && surplus(span[lead] ?? 0)) lead += 1;
    let tail = 0;
    while (tail < span.length - lead && surplus(span[span.length - 1 - tail] ?? 0)) tail += 1;

    const newStart = lead >= 2 ? (span[lead - 1] ?? s.start) + SLOT : s.start;
    const newEnd = tail >= 2 ? (span[span.length - tail] ?? s.end) : s.end;
    if (newStart === s.start && newEnd === s.end) continue;

    if (newEnd - newStart < MIN_SHIFT) {
      if (!span.every((t) => countAt(shifts, role, t) >= 2)) continue;
      changes.push({
        type: "drop",
        role,
        who: s.who.name,
        borrowed: null,
        from: { start: s.start, end: s.end },
        to: null,
        shift: s,
        reason: `Across ${hhmm(s.start)} to ${hhmm(s.end)} the forecast averages ${avgOver(s.start, s.end)} orders an hour, which the other ${label(role)}s on can carry.`,
      });
      shifts.splice(shifts.indexOf(s), 1);
    } else {
      const on = countAt(shifts, role, newStart !== s.start ? s.start : newEnd);
      const parts: string[] = [];
      if (newStart !== s.start)
        parts.push(
          `${hhmm(s.start)} to ${hhmm(newStart)} is forecast at ${avgOver(s.start, newStart)} orders an hour with ${plural(role, on)} on`,
        );
      if (newEnd !== s.end) parts.push(`after ${hhmm(newEnd)} it falls to ${avgOver(newEnd, s.end)} an hour`);
      const text = parts.join(", and ");
      changes.push({
        type: newStart !== s.start ? "later" : "earlier",
        role,
        who: s.who.name,
        borrowed: null,
        shift: s,
        from: { start: s.start, end: s.end },
        to: { start: newStart, end: newEnd },
        reason: `${text.charAt(0).toUpperCase()}${text.slice(1)}.`,
      });
      s.start = newStart;
      s.end = newEnd;
      s.origin = "moved";
    }
    g = gap(curve, shifts, role, per);
  }

  // 2. Peaks: what is left uncovered after moving people. Add one person only if
  // somebody who does this job, at this room, is not already working anywhere today.
  for (const [a, b] of runs(g, (v) => v >= th.add)) {
    const ta = ts[a] ?? open;
    const tb = ts[b] ?? open;
    let start = ta;
    let end = tb + SLOT;
    if (end - start < MIN_SHIFT) {
      const pad = (MIN_SHIFT - (end - start)) / 2;
      start = Math.max(open, start - Math.ceil(pad / SLOT) * SLOT);
      end = Math.min(close, start + MIN_SHIFT);
    }
    if (end - start > MAX_SHIFT) end = start + MAX_SHIFT;
    const before = countAt(shifts, role, ta);
    const top = Math.max(...ts.slice(a, b + 1).map((t) => Math.round(ordersAt(t) * 2)));
    const window = `${hhmm(ta)} to ${hhmm(tb + SLOT)}`;
    const who = freePerson(role, id, busy);
    if (!who) {
      const employed = STAFF.filter((p) => p.role === role && worksAt(p, id)).length;
      const whoIsOn =
        employed === 1
          ? `the only ${label(role)} who works here is`
          : employed === 2
            ? `both ${label(role)}s who work here are`
            : `all ${employed} ${label(role)}s who work here are`;
      gaps.push({
        role,
        start: ta,
        end: tb + SLOT,
        text: `${window} would carry one more ${label(role)} at up to ${top} orders an hour, but ${whoIsOn} already on today. Worth knowing before the rush; there is nobody free to add.`,
      });
      continue;
    }
    busy.add(who.id);
    const s: Working = { role, start, end, who, origin: "add" };
    shifts.push(s);
    changes.push({
      type: "add",
      role,
      who: who.name,
      borrowed: who.site !== id ? who.site : null,
      from: null,
      to: { start, end },
      shift: s,
      reason: `${window} is forecast at up to ${top} orders an hour, and the usual ${weekday(iso)} has ${plural(role, before)} on then.`,
    });
    g = gap(curve, shifts, role, per);
  }
  return { changes, gaps };
}

export interface PlannedShift {
  role: RotaRole;
  start: number;
  end: number;
  paidMin: number;
  mealBreak: boolean;
  costCents: number;
  who: string;
  borrowed: SiteId | null;
  origin: "rota" | "moved" | "add";
}

function cost(shifts: readonly Working[], stat: boolean) {
  let cents = 0;
  let statPremium = 0;
  let paid = 0;
  const lines = shifts.map((s) => {
    const c = shiftCost({
      startMin: s.start,
      endMin: s.end,
      wageCents: wage(s.role),
      salaried: s.who.pay === "salary",
      stat,
    });
    cents += c.cents;
    statPremium += c.statPremiumCents;
    paid += paidMinutes(s.start, s.end);
    return {
      ...s,
      paidMin: paidMinutes(s.start, s.end),
      mealBreak: s.end - s.start > ESA.mealBreakAfterMin,
      costCents: c.cents,
    };
  });
  return { lines, cents, statPremium, paidMin: paid };
}

/**
 * Keep only the few changes worth a manager's attention, ranked by paid time moved,
 * and undo every one that is dropped, so the rota shown is exactly the rota planned.
 */
function keepTop(changes: Draft[], shifts: Working[], busy: Set<string>): Draft[] {
  if (changes.length <= MAX_CHANGES_PER_SITE) return changes;
  const weight = (c: Draft) => Math.abs((c.to ? c.to.end - c.to.start : 0) - (c.from ? c.from.end - c.from.start : 0));
  const keep = new Set([...changes].sort((a, b) => weight(b) - weight(a)).slice(0, MAX_CHANGES_PER_SITE));
  for (const c of changes) {
    if (keep.has(c)) continue;
    if (c.type === "add") {
      shifts.splice(shifts.indexOf(c.shift), 1);
      busy.delete(c.shift.who.id);
    } else if (c.type === "drop" && c.from) {
      shifts.push({ ...c.shift, start: c.from.start, end: c.from.end, origin: "rota" });
    } else if (c.from) {
      c.shift.start = c.from.start;
      c.shift.end = c.from.end;
      c.shift.origin = "rota";
    }
  }
  return changes.filter((c) => keep.has(c));
}

export interface ChartPoint {
  t: number;
  /** Forecast orders an hour. */
  orders: number;
  /** What the usual rota's lead role can carry, orders an hour. */
  before: number;
  /** What the proposed rota's lead role can carry. */
  after: number;
}

export interface OvertimeRule {
  role: RotaRole;
  start: number;
  end: number;
  overtimeCents: number;
  text: string;
}

export interface SitePlan {
  id: SiteId;
  name: string;
  format: string;
  hours: [string, string];
  forecast: {
    orders: number;
    salesCents: number;
    usualOrders: number;
    baselineOrders: number;
    rotaOrders: number;
    baselineDates: IsoDate[];
    adjustments: Adjustment[];
  };
  /** The flexible role the chart draws: the one that carries the most hours here. */
  lead: RotaRole;
  chart: ChartPoint[];
  changes: Change[];
  gaps: Gap[];
  rules: OvertimeRule[];
  shifts: PlannedShift[];
  unfilledUsual: { role: RotaRole; start: number; end: number }[];
  usual: { paidMin: number; cents: number; pct: number };
  proposed: { paidMin: number; cents: number; pct: number; statPremiumCents: number };
  statOffCents: number;
}

function planSite(id: SiteId, iso: IsoDate, weather: Weather | null, busy: Set<string>): SitePlan {
  const fc = forecast(id, iso, weather);
  const stat = !!statHoliday(iso);
  const th = stat ? THRESHOLDS.stat : THRESHOLDS.ordinary;
  const day = weekday(iso);

  const { filled: rota, empty } = staffRota(id, iso, busy);
  const shifts = rota.map((s) => ({ ...s }));
  const roles = [...new Set(rota.map((s) => s.role))].filter((r) => FLEX.has(r));
  const results = roles.map((r) => flexRole(id, iso, fc.curve, rota, shifts, r, th, busy));
  const drafts = keepTop(
    results.flatMap((r) => r.changes),
    shifts,
    busy,
  );
  // A person a dropped shift sent home is free again for the rest of the group.
  for (const c of drafts) if (c.type === "drop") busy.delete(c.shift.who.id);

  const usual = cost(rota, stat);
  const proposed = cost(shifts, stat);
  const sales = fc.salesCents;

  // The usual rota can already break a rule. The planner does not quietly fix it,
  // because the fix (an earlier finish, a second short shift) is a manager's call; it
  // says so, with the cost, every time that day comes round.
  const rules: OvertimeRule[] = stat
    ? []
    : rota
        .filter((x) => x.who.pay !== "salary" && paidMinutes(x.start, x.end) > ESA.dailyOvertimeAfterMin)
        .map((x) => {
          const c = shiftCost({ startMin: x.start, endMin: x.end, wageCents: wage(x.role) });
          return {
            role: x.role,
            start: x.start,
            end: x.end,
            overtimeCents: c.overtimeCents,
            text: `The usual ${day} puts ${x.who.name}, ${label(x.role)}, on ${hhmm(x.start)} to ${hhmm(x.end)}: ${(paidMinutes(x.start, x.end) / 60).toFixed(1)} paid hours, past BC's 8 hour daily overtime line (Employment Standards Act s.40). The time over 8 hours costs 1.5 times, about $${(c.overtimeCents / 100).toFixed(2)} extra each ${day}. An earlier finish or a second short shift would avoid it.`,
          };
        });

  // The headline role for the chart: the flexible role that carries the most hours in
  // this room. Baristas at a cafe, servers in a dining room.
  const hoursOf = (r: RotaRole) => rota.filter((x) => x.role === r).reduce((a, x) => a + (x.end - x.start), 0);
  const lead = [...roles].sort((a, b) => hoursOf(b) - hoursOf(a))[0] ?? "server";
  const per = productivity(id, iso, rota, lead);
  const u = Number.isFinite(per) ? per * 2 : 0;
  const chart: ChartPoint[] = fc.curve.map(({ t, orders }) => ({
    t,
    orders: orders * 2,
    before: countAt(rota, lead, t) * u,
    after: countAt(shifts, lead, t) * u,
  }));

  const changes: Change[] = drafts.map((c, i) => {
    const salaried = STAFF.find((p) => p.name === c.who)?.pay === "salary";
    // Priced with the same function as the rota, so overriding a change moves the
    // page's labour figure by exactly what that change was worth, overtime and all.
    const price = (w: { start: number; end: number } | null) =>
      w ? shiftCost({ startMin: w.start, endMin: w.end, wageCents: wage(c.role), salaried, stat }).cents : 0;
    // What each change does to the chart's proposed line, so the page can rebuild the
    // line from only the changes a manager has kept. Without it, overriding a change
    // would leave the chart showing a rota nobody approved.
    const cap: CapWindow[] = [];
    if (c.role === lead) {
      if (c.type === "add" && c.to) cap.push({ from: c.to.start, to: c.to.end, d: u });
      else if (c.type === "drop" && c.from) cap.push({ from: c.from.start, to: c.from.end, d: -u });
      else if (c.from && c.to) {
        if (c.to.start > c.from.start) cap.push({ from: c.from.start, to: c.to.start, d: -u });
        if (c.to.end < c.from.end) cap.push({ from: c.to.end, to: c.from.end, d: -u });
      }
    }
    const { shift: _shift, ...rest } = c;
    return {
      ...rest,
      id: `${id}-${i + 1}`,
      deltaMin: (c.to ? paidMinutes(c.to.start, c.to.end) : 0) - (c.from ? paidMinutes(c.from.start, c.from.end) : 0),
      deltaCents: price(c.to) - price(c.from),
      cap,
    };
  });

  // On a statutory holiday, eligible staff who are NOT working are still owed an
  // average day's pay (s.45). That cost does not depend on the rota, so it is kept out
  // of the labour figure and reported beside it.
  const working = new Set(shifts.map((s) => s.who.id));
  const statOff = stat
    ? STAFF.filter((p) => p.site === id && p.pay === "hourly" && !working.has(p.id) && p.role !== "owner").reduce(
        (a, p) => a + Math.round(7.5 * wage(p.role as RotaRole)),
        0,
      )
    : 0;

  const profile = SITES.find((x) => x.harbourId === id);
  const [open, close] = openingHours(iso);
  return {
    id,
    name: profile?.name ?? id,
    format: profile?.format ?? "",
    hours: [hhmm(open), hhmm(close)],
    forecast: {
      orders: Math.round(fc.orders),
      salesCents: sales,
      usualOrders: Math.round(fc.usualOrders),
      baselineOrders: Math.round(fc.baselineOrders),
      rotaOrders: Math.round(fc.rotaOrders),
      baselineDates: fc.baselineDates,
      adjustments: fc.adjustments,
    },
    lead,
    chart,
    changes,
    gaps: results.flatMap((r) => r.gaps).slice(0, 1),
    rules,
    shifts: proposed.lines
      .map((l) => ({
        role: l.role,
        start: l.start,
        end: l.end,
        paidMin: l.paidMin,
        mealBreak: l.mealBreak,
        costCents: l.costCents,
        who: l.who.name,
        borrowed: l.who.site !== id ? l.who.site : null,
        origin: l.origin,
      }))
      .sort((x, y) => x.start - y.start || x.role.localeCompare(y.role)),
    unfilledUsual: empty,
    usual: { paidMin: usual.paidMin, cents: usual.cents, pct: sales ? (usual.cents / sales) * 100 : 0 },
    proposed: {
      paidMin: proposed.paidMin,
      cents: proposed.cents,
      pct: sales ? (proposed.cents / sales) * 100 : 0,
      statPremiumCents: proposed.statPremium,
    },
    statOffCents: statOff,
  };
}

export interface Plan {
  date: IsoDate;
  weekday: string;
  stat: string | null;
  sites: SitePlan[];
  totals: {
    orders: number;
    salesCents: number;
    changes: number;
    usualCents: number;
    proposedCents: number;
    usualPaidMin: number;
    proposedPaidMin: number;
    usualPct: number;
    proposedPct: number;
    statPremiumCents: number;
    statOffCents: number;
    unfilledUsual: number;
  };
}

export function plan(iso: IsoDate, weather: Weather | null): Plan {
  // One shift per person per day across the whole group, so the rooms are planned in
  // turn against a shared list of who is already working.
  const busy = new Set<string>();
  const sites = SITES.map((b) => planSite(b.harbourId, iso, weather, busy));
  const sum = (f: (s: SitePlan) => number) => sites.reduce((a, s) => a + f(s), 0);
  const sales = sum((s) => s.forecast.salesCents);
  return {
    date: iso,
    weekday: weekday(iso),
    stat: statHoliday(iso),
    sites,
    totals: {
      orders: sum((s) => s.forecast.orders),
      salesCents: sales,
      changes: sum((s) => s.changes.length),
      usualCents: sum((s) => s.usual.cents),
      proposedCents: sum((s) => s.proposed.cents),
      usualPaidMin: sum((s) => s.usual.paidMin),
      proposedPaidMin: sum((s) => s.proposed.paidMin),
      usualPct: sales ? (sum((s) => s.usual.cents) / sales) * 100 : 0,
      proposedPct: sales ? (sum((s) => s.proposed.cents) / sales) * 100 : 0,
      statPremiumCents: sum((s) => s.proposed.statPremiumCents),
      statOffCents: sum((s) => s.statOffCents),
      unfilledUsual: sum((s) => s.unfilledUsual.length),
    },
  };
}
