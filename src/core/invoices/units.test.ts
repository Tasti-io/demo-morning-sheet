import { describe, expect, it } from "vitest";
import { LB_PER_KG, packBaseQuantity, parsePack, UnitError, unitCost } from "./units.js";

describe("unit normalization", () => {
  it("a 25 lb case at $90 prices at $7.94/kg", () => {
    expect(unitCost({ cases: 1, pack: "25 lb", lineTotalCents: 9000 }).unitCostCents).toBeCloseTo(793.66, 1);
  });
  it("5 x 2.5 kg is read as 12.5 kg a case", () => {
    expect(unitCost({ cases: 1, pack: "5 x 2.5 kg", lineTotalCents: 10000 }).baseQuantity).toBe(12.5);
  });
  it("pounds and kilograms land on the same number", () => {
    const lb = unitCost({ cases: 1, pack: "25 lb", lineTotalCents: 9000 }).unitCostCents;
    const kg = unitCost({ cases: 1, pack: "11.33980925 kg", lineTotalCents: 9000 }).unitCostCents;
    expect(Math.abs(lb - kg)).toBeLessThan(0.01);
  });
  it("an unreadable pack throws instead of guessing", () => {
    expect(() => unitCost({ cases: 1, pack: "banana box", lineTotalCents: 9000 })).toThrow(UnitError);
  });
  it("a pack we cannot parse returns null", () => {
    expect(parsePack("banana box")).toBeNull();
  });
});

describe("parsePack", () => {
  it.each([
    ["5 x 2.5 KG", { count: 5, size: 2.5, unit: "kg" }],
    ["6/4 L", { count: 6, size: 4, unit: "l" }],
    ["12x1L", { count: 12, size: 1, unit: "l" }],
    ["36 x 454 G", { count: 36, size: 454, unit: "g" }],
    ["CS 25 LB", { count: 1, size: 25, unit: "lb" }],
    ["2.5KG", { count: 1, size: 2.5, unit: "kg" }],
    ["48 ct", { count: 1, size: 48, unit: "ct" }],
    ["500 ct", { count: 1, size: 500, unit: "ct" }],
    ["4 GAL", { count: 1, size: 4, unit: "gal" }],
    ["2 DOZ", { count: 1, size: 2, unit: "doz" }],
  ] as const)("reads %s", (text, expected) => {
    expect(parsePack(text)).toEqual(expected);
  });

  it.each(["CS", "banana box", "", "CASE", "5 x 2 boxes", "12 bunches", "3 constructor"])(
    "refuses to guess at %j",
    (t) => {
      expect(parsePack(t)).toBeNull();
    },
  );
});

describe("conversion", () => {
  it("pounds, ounces, millilitres and dozens become base units", () => {
    expect(packBaseQuantity(parsePack("25 LB"))?.quantity).toBeCloseTo(25 * LB_PER_KG, 9);
    expect(packBaseQuantity(parsePack("12 x 500 ML"))).toEqual({ quantity: 6, base: "l" });
    expect(packBaseQuantity(parsePack("2 DZ"))).toEqual({ quantity: 24, base: "ea" });
  });
  it("a line with no cases is refused, not divided by zero", () => {
    expect(() => unitCost({ cases: 0, pack: "4 kg", lineTotalCents: 1000 })).toThrow(UnitError);
  });
  it("cases times pack, then divide", () => {
    const u = unitCost({ cases: 4, pack: "5 x 2.5 KG", lineTotalCents: 47250 });
    expect(u).toEqual({ unitCostCents: 945, baseQuantity: 50, base: "kg" });
  });
});
