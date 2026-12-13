import { describe, expect, it } from "vitest";
import { formatCents, formatDollars, formatPct, toCents } from "./money.js";

describe("printed money", () => {
  it("thousands separators survive", () => {
    expect(toCents("1,284.55")).toBe(128455);
  });
  it("a bracketed credit is negative", () => {
    expect(toCents("(3.50)")).toBe(-350);
  });
  it.each<[string | number | null | undefined, number | null]>([
    ["$12.40", 1240],
    ["12", 1200],
    [12.4, 1240],
    ["3.50-", -350],
    ["-3.50", -350],
    ["CAD 1,000.00", 100000],
    ["", null],
    ["n/a", null],
    [null, null],
    [undefined, null],
  ])("%j is %j cents", (printed, cents) => {
    expect(toCents(printed)).toBe(cents);
  });
  it("never produces fractional cents", () => {
    for (const s of ["0.005", "1.015", "19.999", "1,234.567"]) expect(Number.isInteger(toCents(s))).toBe(true);
  });
});

describe("formatting", () => {
  it.each<[number | null, string]>([
    [128455, "$1,284.55"],
    [-350, "-$3.50"],
    [217.1875, "$2.17"],
    [null, ""],
  ])("formatCents(%j) is %j", (c, text) => {
    expect(formatCents(c)).toBe(text);
  });
  it.each<[number, string]>([
    [1284455, "$12,845"],
    [-2500000, "-$25,000"],
    [49, "$0"],
    [-49, "$0"],
  ])("formatDollars(%j) is %j", (c, text) => {
    expect(formatDollars(c)).toBe(text);
  });
  it("percentages carry one place", () => {
    expect(formatPct(28.149)).toBe("28.1%");
  });
});
