import { describe, expect, it } from "vitest";
import { STAFF } from "../../harbour/index.js";
import { addDays, ESA, shiftCost } from "../bc.js";
import { forecast, slots } from "./demand.js";
import { MAX_CHANGES_PER_SITE, MIN_SHIFT, plan, runs } from "./plan.js";
import { isWet, sky, type Weather } from "./weather.js";

const days = Array.from({ length: 60 }, (_, k) => addDays("2026-10-09", k));
const plans = days.map((d) => plan(d, null));
const everyShift = plans.flatMap((p) => p.sites.flatMap((s) => s.shifts));
const everyChange = plans.flatMap((p) => p.sites.flatMap((s) => s.changes));
const names = new Set(STAFF.map((p) => p.name));
const w = (x: Partial<Weather>): Weather => ({
  source: "test",
  code: 3,
  tempMaxC: 13,
  precipitationMm: 0,
  precipitationChance: 10,
  ...x,
});

describe("the Tomorrow plan, over 60 days", () => {
  it("nobody works two shifts on one day, anywhere in the group", () => {
    for (const p of plans) {
      const who = p.sites.flatMap((s) => s.shifts.map((x) => x.who));
      expect(new Set(who).size).toBe(who.length);
    }
  });
  it("every shift has a real person on it", () => {
    expect(everyShift.every((x) => names.has(x.who))).toBe(true);
  });
  it("no shift the planner adds or moves runs into daily overtime", () => {
    expect(everyShift.filter((x) => x.origin !== "rota").every((x) => x.paidMin <= ESA.dailyOvertimeAfterMin)).toBe(
      true,
    );
  });
  it("any overtime already in the usual rota is reported, not hidden", () => {
    const longRota = (s: (typeof plans)[number]["sites"][number]) =>
      s.shifts.filter((x) => x.origin === "rota" && x.role !== "manager" && x.paidMin > ESA.dailyOvertimeAfterMin);
    expect(plans.flatMap((p) => p.sites.flatMap(longRota)).length).toBeGreaterThan(0);
    for (const p of plans) if (!p.stat) for (const s of p.sites) expect(s.rules).toHaveLength(longRota(s).length);
  });
  it("an hour past eight costs 1.5 times for staff, nothing extra for a manager", () => {
    expect(shiftCost({ startMin: 0, endMin: 570, wageCents: 2000 }).overtimeCents).toBe(1000);
    expect(shiftCost({ startMin: 0, endMin: 570, wageCents: 3000, salaried: true }).overtimeCents).toBe(0);
  });
  it("no added or moved shift is shorter than three hours", () => {
    expect(everyShift.filter((x) => x.origin !== "rota").every((x) => x.end - x.start >= MIN_SHIFT)).toBe(true);
  });
  it("every change carries a reason and a named person", () => {
    expect(everyChange.every((c) => c.reason.length > 20 && names.has(c.who))).toBe(true);
  });
  it("no reason uses a question mark", () => {
    expect(everyChange.some((c) => c.reason.includes("?"))).toBe(false);
  });
  it("never more than four changes in a room", () => {
    expect(plans.every((p) => p.sites.every((s) => s.changes.length <= MAX_CHANGES_PER_SITE))).toBe(true);
  });
  it("the paid hours move by exactly the sum of the changes", () => {
    for (const p of plans)
      for (const s of p.sites)
        expect(s.proposed.paidMin - s.usual.paidMin).toBe(s.changes.reduce((a, c) => a + c.deltaMin, 0));
  });
  it("and the wage bill moves by exactly the sum of the changes, to the cent", () => {
    for (const p of plans)
      for (const s of p.sites)
        expect(s.proposed.cents - s.usual.cents).toBe(s.changes.reduce((a, c) => a + c.deltaCents, 0));
  });
  it("the chart's proposed line is the usual line plus every change", () => {
    for (const p of plans)
      for (const s of p.sites)
        for (const pt of s.chart) {
          const moved = s.changes
            .flatMap((c) => c.cap)
            .filter((x) => x.from <= pt.t && pt.t < x.to)
            .reduce((a, x) => a + x.d, 0);
          expect(Math.abs(pt.before + moved - pt.after)).toBeLessThan(1e-6);
        }
  });
  it("it proposes changes on most days, not none and not noise", () => {
    expect(plans.filter((p) => p.totals.changes > 0).length).toBeGreaterThanOrEqual(45);
  });
  it("the same day plans the same way twice", () => {
    expect(JSON.stringify(plan("2026-10-09", null))).toBe(JSON.stringify(plan("2026-10-09", null)));
  });
  it("change ids are unique and name their room", () => {
    for (const p of plans) {
      const ids = p.sites.flatMap((s) => s.changes.map((c) => c.id));
      expect(new Set(ids).size).toBe(ids.length);
      for (const s of p.sites) for (const c of s.changes) expect(c.id.startsWith(`${s.id}-`)).toBe(true);
    }
  });
  it("every shift sits inside the day and the chart covers every open half hour", () => {
    for (const p of plans)
      for (const s of p.sites) {
        expect(s.chart.map((x) => x.t)).toEqual(slots(p.date));
        for (const x of s.shifts) expect(x.end).toBeGreaterThan(x.start);
      }
  });
  it("totals are the sum of the rooms", () => {
    for (const p of plans) {
      expect(p.totals.proposedCents).toBe(p.sites.reduce((a, s) => a + s.proposed.cents, 0));
      expect(p.totals.changes).toBe(p.sites.reduce((a, s) => a + s.changes.length, 0));
    }
  });
  it("Langley, built for a busier room, gives hours back more often than it adds them", () => {
    const langley = everyChange.filter((c) => c.id.startsWith("langley-"));
    expect(langley.reduce((a, c) => a + c.deltaMin, 0)).toBeLessThan(0);
  });
  it("a borrowed person is named with their home room", () => {
    for (const c of everyChange.filter((x) => x.borrowed)) {
      expect(STAFF.find((p) => p.name === c.who)?.site).toBe(c.borrowed);
    }
  });
});

describe("weather and the calendar", () => {
  const wet = plan("2026-10-09", w({ code: 63, tempMaxC: 12, precipitationMm: 9, precipitationChance: 90 }));
  const dry = plan("2026-10-09", w({ code: 0, tempMaxC: 15, precipitationMm: 0, precipitationChance: 0 }));
  it("rain lowers the waterfront room and lifts the mall", () => {
    expect(wet.sites[0]?.forecast.orders).toBeLessThan(dry.sites[0]?.forecast.orders ?? 0);
    expect(wet.sites[2]?.forecast.orders).toBeGreaterThan(dry.sites[2]?.forecast.orders ?? 0);
  });
  it("drizzle is not rain: 0.7 mm leaves the plan alone", () => {
    const drizzle = plan("2026-10-09", w({ code: 53, precipitationMm: 0.7, precipitationChance: 90 }));
    const cloud = plan("2026-10-09", w({ code: 3, precipitationMm: 0, precipitationChance: 10 }));
    expect(JSON.stringify(drizzle.sites.map((s) => s.forecast))).toBe(
      JSON.stringify(cloud.sites.map((s) => s.forecast)),
    );
  });
  it("and a real 5 mm is", () => {
    const p = plan("2026-10-09", w({ code: 63, precipitationMm: 5, precipitationChance: 80 }));
    expect(p.sites[0]?.forecast.adjustments.some((a) => a.key === "rain")).toBe(true);
  });
  it("a warm dry day is patio weather at the waterfront", () => {
    const warm = forecast("harbour", "2026-07-15", w({ code: 0, tempMaxC: 27 }));
    expect(warm.adjustments.map((a) => a.key)).toEqual(["warm"]);
    expect(warm.adjustments[0]?.factor).toBeGreaterThan(1);
  });
  it("Thanksgiving carries a holiday premium, an ordinary Tuesday none", () => {
    expect(plan("2026-10-12", null).totals.statPremiumCents).toBeGreaterThan(0);
    expect(plan("2026-10-13", null).totals.statPremiumCents).toBe(0);
  });
  it("on a holiday the staff who are off are still owed a day, reported apart", () => {
    const p = plan("2026-10-12", null);
    expect(p.stat).toBe("Thanksgiving Day");
    expect(p.totals.statOffCents).toBeGreaterThan(0);
    expect(p.sites.every((s) => s.rules.length === 0)).toBe(true);
  });
  it("the long weekend is labelled on the Friday", () => {
    const f = forecast("langley", "2026-10-09", null);
    expect(f.adjustments).toMatchObject([{ key: "eve", label: "the Thanksgiving long weekend" }]);
  });
  it("sky codes read as words", () => {
    expect([0, 2, 45, 53, 63, 73, 81, 95].map(sky)).toEqual([
      "clear",
      "cloud",
      "fog",
      "drizzle",
      "rain",
      "snow",
      "showers",
      "thunderstorms",
    ]);
  });
  it("a rain code with no amount counts only when likely", () => {
    const noAmount = (chance: number) => ({
      source: "t",
      code: 63,
      tempMaxC: 10,
      precipitationMm: null as unknown as number,
      precipitationChance: chance,
    });
    expect(isWet(noAmount(80))).toBe(true);
    expect(isWet(noAmount(40))).toBe(false);
    expect(isWet(null)).toBe(false);
  });
});

describe("runs", () => {
  it("finds stretches, including one that reaches the end", () => {
    expect(runs([0, 1, 1, 0, 1], (v) => v > 0)).toEqual([
      [1, 2],
      [4, 4],
    ]);
    expect(runs([], (v) => v > 0)).toEqual([]);
  });
});
