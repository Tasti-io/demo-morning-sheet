import { describe, expect, it } from "vitest";
import { loadPos } from "./fixtures/pos.js";
import { buildSheet, exceptions, SHEET_RULES, type SiteDay } from "./sheet.js";

const base: SiteDay = {
  id: "T",
  name: "Test",
  format: "Room",
  weekday: "Tuesday",
  orders: 300,
  netSales: 600000,
  medianSales: 600000,
  labourCost: 150000,
  labourPct: 25,
  voids: 1,
  closedEarly: false,
  lastSale: "16:51",
  hasLabour: true,
};
const rules = (s: Partial<SiteDay>) => exceptions({ ...base, ...s }).map((e) => e.rule);

describe("exception rules: each site against its own normal", () => {
  it("a site on its own median is not flagged", () => {
    expect(exceptions(base)).toEqual([]);
  });
  it("20% below its own median is flagged down", () => {
    expect(exceptions({ ...base, netSales: 480000 }).some((e) => e.level === "down")).toBe(true);
  });
  it("25% above its own median is flagged up", () => {
    expect(exceptions({ ...base, netSales: 750000 }).some((e) => e.level === "up")).toBe(true);
  });
  it("a 10% dip is noise, not a flag", () => {
    expect(exceptions({ ...base, netSales: 540000 })).toEqual([]);
  });
  it("labour at 36% is flagged", () => {
    expect(exceptions({ ...base, labourPct: 36 }).some((e) => e.text.includes("labour"))).toBe(true);
  });
  it("labour at 30% is not", () => {
    expect(rules({ labourPct: 30 })).not.toContain("labour");
  });
  it("4 voids on 300 orders stays quiet", () => {
    expect(exceptions({ ...base, voids: 4 }).some((e) => e.text.includes("voids"))).toBe(false);
  });
  it("4 voids on 40 orders is flagged", () => {
    expect(exceptions({ ...base, voids: 4, orders: 40 }).some((e) => e.text.includes("voids"))).toBe(true);
  });
  it("closing early is flagged", () => {
    expect(exceptions({ ...base, closedEarly: true }).some((e) => e.text.includes("closing"))).toBe(true);
  });

  it.each([
    [-0.17, []],
    [-0.18, ["sales"]],
    [0.21, []],
    [0.22, ["sales"]],
  ] as const)("the sales edge at %d is exact", (move, expected) => {
    expect(rules({ netSales: Math.round(base.medianSales * (1 + move)) })).toEqual(expected);
  });
  it("the labour edge is inclusive at 34%", () => {
    expect(rules({ labourPct: SHEET_RULES.labourPct })).toEqual(["labour"]);
    expect(rules({ labourPct: SHEET_RULES.labourPct - 0.01 })).toEqual([]);
  });
  it("a source with no shift data is never flagged on labour", () => {
    expect(rules({ labourPct: 0, hasLabour: false })).toEqual([]);
  });
  it("two voids is never a pattern, whatever the rate", () => {
    expect(rules({ voids: 2, orders: 10 })).toEqual([]);
  });
  it("a site with no median is not divided by zero", () => {
    expect(rules({ medianSales: 0 })).toEqual([]);
  });
  it("flags read as sentences, with the weekday", () => {
    expect(exceptions({ ...base, netSales: 480000 })[0]?.text).toBe("20.0% below its own Tuesday median");
  });
});

describe("sheet assembly", () => {
  const { sites, meta } = loadPos("2026-10-08");
  const sheet = buildSheet(sites, meta);

  it("four sites", () => {
    expect(sheet.sites).toHaveLength(4);
  });
  it("totals add up", () => {
    expect(sheet.totals.netSales).toBe(sheet.sites.reduce((a, s) => a + s.netSales, 0));
    expect(sheet.totals.orders).toBe(sheet.sites.reduce((a, s) => a + s.orders, 0));
  });
  it("average ticket is sales over orders", () => {
    expect(Math.round(sheet.totals.avgTicket)).toBe(Math.round(sheet.totals.netSales / sheet.totals.orders));
  });
  it("needsAttention only lists sites with a down flag", () => {
    expect(
      sheet.needsAttention.every((n) =>
        sheet.sites.find((s) => s.name === n)?.exceptions.some((e) => e.level === "down"),
      ),
    ).toBe(true);
  });
  it("no site reports a labour share above 100%", () => {
    expect(sheet.sites.every((s) => s.labourPct < 100)).toBe(true);
  });
  it("money stays in integer cents", () => {
    for (const s of sheet.sites)
      for (const v of [s.netSales, s.labourCost, s.medianSales]) expect(Number.isInteger(v)).toBe(true);
  });
  it("reports yesterday, by name", () => {
    expect(sheet.forDate).toBe("2026-10-07");
    expect(sheet.weekday).toBe("Wednesday");
    expect(sheet.sites.every((s) => s.weekday === "Wednesday")).toBe(true);
  });
  it("the last sale sits just before that weekday's closing time", () => {
    // Wednesday closes at 17:00.
    expect(sheet.sites.every((s) => s.lastSale !== null && s.lastSale < "17:00" && s.lastSale >= "15:30")).toBe(true);
  });
  it("the notice is carried through", () => {
    expect(buildSheet(sites, meta, "said").notice).toBe("said");
  });
});

describe("determinism", () => {
  it("same day gives identical numbers", () => {
    expect(JSON.stringify(loadPos("2026-10-08").sites)).toBe(JSON.stringify(loadPos("2026-10-08").sites));
  });
  it("a different day gives different numbers", () => {
    expect(JSON.stringify(loadPos("2026-10-08").sites)).not.toBe(JSON.stringify(loadPos("2026-10-09").sites));
  });
  it("over a year of days, labour stays plausible and every site has a last sale", () => {
    for (let k = 0; k < 365; k += 1) {
      const d = new Date(Date.UTC(2026, 0, 1 + k)).toISOString().slice(0, 10);
      for (const s of loadPos(d).sites) {
        expect(s.labourPct).toBeGreaterThan(15);
        expect(s.labourPct).toBeLessThan(45);
        expect(s.lastSale).toMatch(/^\d{2}:\d{2}$/);
      }
    }
  });
});
