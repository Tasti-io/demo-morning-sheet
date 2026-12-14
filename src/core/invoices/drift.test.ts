import { describe, expect, it } from "vitest";
import { loadInvoices } from "../fixtures/invoices.js";
import { findMoves, ingest, RULES, type StoredInvoice } from "./drift.js";

const asOf = "2026-10-05";
const { invoices } = loadInvoices(asOf);
const moves = findMoves(invoices, asOf);
const kindOf = (id: string) => moves.findings.filter((f) => f.itemId === id).map((f) => f.kind);

describe("cost findings", () => {
  it("the steady riser is reported as a creep", () => {
    expect(kindOf("mozzarella")).toContain("creep");
  });
  it("the riser carries its stale menu price", () => {
    const f = moves.findings.find((x) => x.itemId === "mozzarella" && x.kind === "creep");
    expect(f && "menu" in f ? f.menu?.item : null).toBe("Margherita");
  });
  it("the same cut at two suppliers is reported as a spread", () => {
    expect(kindOf("chicken-thigh")).toContain("spread");
  });
  it("the faller is reported, not hidden", () => {
    expect(kindOf("oat-milk")).toContain("relief");
  });
  it("a noisy, trendless item stays quiet", () => {
    expect(kindOf("avocado")).toEqual([]);
  });
  it("a 35% rise on a tiny spend stays quiet", () => {
    expect(kindOf("napkins")).toEqual([]);
  });
  it("a flat item stays quiet", () => {
    expect(kindOf("flour")).toEqual([]);
  });
  it("nothing below the dollar floor is reported", () => {
    expect(moves.findings.every((f) => Math.abs(f.monthlyImpactCents) >= RULES.minMonthlyImpactCents)).toBe(true);
  });
  it("every finding points at a real invoice", () => {
    const ids = new Set(invoices.map((i) => i.id));
    for (const f of moves.findings) {
      if (f.kind === "spread") continue;
      expect(ids.has(f.evidence.from.invoice)).toBe(true);
      expect(ids.has(f.evidence.to.invoice)).toBe(true);
    }
  });
  it("findings are ordered by money, largest first", () => {
    const sizes = moves.findings.map((f) => Math.abs(f.monthlyImpactCents));
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });
  it("the totals are the sum of the findings", () => {
    const down = moves.findings.filter((f) => f.level === "down").reduce((a, f) => a + f.monthlyImpactCents, 0);
    const up = moves.findings.filter((f) => f.level === "up").reduce((a, f) => a + f.monthlyImpactCents, 0);
    expect(moves.totals.monthlyAgainstCents).toBeCloseTo(down, 6);
    expect(moves.totals.monthlyForCents).toBeCloseTo(up, 6);
    expect(moves.totals.monthlyNetCents).toBeCloseTo(down + up, 6);
    expect(moves.totals.invoicesRead).toBe(invoices.length);
  });
  it("the creep is what the sample was built to show: about $7.90 to about $9.45 a kilogram", () => {
    const f = moves.findings.find((x) => x.kind === "creep");
    if (f?.kind !== "creep") throw new Error("no creep");
    expect(f.wasCents).toBeGreaterThan(780);
    expect(f.wasCents).toBeLessThan(860);
    expect(f.nowCents).toBeGreaterThan(920);
    expect(f.nowCents).toBeLessThan(960);
  });
  it("the spread names the cheaper supplier first", () => {
    const f = moves.findings.find((x) => x.kind === "spread");
    if (f?.kind !== "spread") throw new Error("no spread");
    expect(f.cheap.supplier).toBe("Fraser Valley Meats");
    expect(f.dear.supplier).toBe("Pacific Foodservice");
  });
  it("a trend series exists for every tracked item, in date order", () => {
    expect(Object.keys(moves.series)).toHaveLength(moves.totals.itemsTracked);
    for (const pts of Object.values(moves.series)) {
      expect(pts.map((p) => p.date)).toEqual([...pts.map((p) => p.date)].sort());
    }
  });
});

describe("reconciliation", () => {
  const goods = [{ description: "MOZZ SHRD WHL MLK", pack: "5 x 2.5 kg", cases: 4, lineTotalCents: 46200 }];
  const inv = (x: Partial<StoredInvoice>): StoredInvoice => ({
    id: "T",
    supplier: "T",
    date: "2026-09-28",
    lines: goods,
    totalCents: null,
    ...x,
  });
  const notReconciled = (x: Partial<StoredInvoice>) =>
    ingest([inv(x)]).review.filter((r) => r.kind === "does-not-reconcile");

  it("freight and tax do not trigger a false alarm", () => {
    expect(notReconciled({ subtotalCents: 46200, totalCents: 48050 })).toEqual([]);
  });
  it("a subtotal that really disagrees is still caught", () => {
    expect(notReconciled({ subtotalCents: 50000, totalCents: 52000 })).toMatchObject([{ basis: "subtotal" }]);
  });
  it("an invoice with no printed subtotal falls back to its total", () => {
    expect(notReconciled({ totalCents: 50000 })).toMatchObject([
      { basis: "total", linesCents: 46200, statedCents: 50000 },
    ]);
  });
  it("one cent of rounding is tolerated, two are not", () => {
    expect(notReconciled({ totalCents: 46201 })).toEqual([]);
    expect(notReconciled({ totalCents: 46202 })).toHaveLength(1);
  });
  it("nothing printed means nothing to check", () => {
    expect(notReconciled({ totalCents: null })).toEqual([]);
  });
});

describe("what gets held back", () => {
  const kinds = new Set(moves.review.map((r) => r.kind));
  it("an unmatched description goes to review", () => {
    expect(kinds.has("unmatched")).toBe(true);
  });
  it("an unreadable pack goes to review", () => {
    expect(kinds.has("unreadable-pack")).toBe(true);
  });
  it("an invoice that does not add up goes to review", () => {
    expect(kinds.has("does-not-reconcile")).toBe(true);
  });
  it("held-back lines are not priced into the findings", () => {
    expect(moves.findings.every((f) => f.itemId !== "croissant")).toBe(true);
  });
  it("exactly the three planted problems, once each", () => {
    expect(moves.review.map((r) => r.kind).sort()).toEqual(["does-not-reconcile", "unmatched", "unreadable-pack"]);
  });
  it("a matched line with no pack and nothing in the catalog is held back, not guessed", () => {
    const r = ingest([
      {
        id: "R",
        supplier: "Shop",
        date: "2026-09-28",
        totalCents: 1899,
        lines: [{ code: "5058014", description: "BLUE CHEESE", pack: null, cases: 1, lineTotalCents: 1899 }],
      },
    ]);
    expect(r.observations).toEqual([]);
    expect(r.review).toMatchObject([{ kind: "no-pack-printed", itemId: "blue-cheese" }]);
  });
});

describe("invoice determinism", () => {
  it("the same day reads the same both times", () => {
    expect(JSON.stringify(findMoves(loadInvoices(asOf).invoices, asOf).findings)).toBe(JSON.stringify(moves.findings));
  });
  it("the planted findings hold on any day of the year", () => {
    for (let k = 0; k < 365; k += 7) {
      const d = new Date(Date.UTC(2026, 0, 1 + k)).toISOString().slice(0, 10);
      const m = findMoves(loadInvoices(d).invoices, d);
      const kinds = m.findings.map((f) => `${f.itemId}:${f.kind}`).sort();
      expect(kinds).toEqual(["chicken-thigh:spread", "mozzarella:creep", "oat-milk:relief"]);
    }
  });
});
