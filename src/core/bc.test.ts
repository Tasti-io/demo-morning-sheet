import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  dow,
  ESA,
  hhmm,
  isIsoDate,
  longWeekend,
  paidMinutes,
  STAT_HOLIDAYS,
  shiftCost,
  shortName,
  statHoliday,
  vancouverToday,
  weekday,
} from "./bc.js";
import { baselineDates } from "./forecast/demand.js";

const in2026 = Object.entries(STAT_HOLIDAYS).filter(([d]) => d.startsWith("2026"));
const MONDAYS = ["Family Day", "Victoria Day", "B.C. Day", "Labour Day", "Thanksgiving Day"];

describe("British Columbia: the calendar", () => {
  it("eleven statutory holidays in 2026", () => {
    expect(in2026).toHaveLength(11);
  });
  it("and eleven in 2027, the same eleven", () => {
    const in2027 = Object.entries(STAT_HOLIDAYS).filter(([d]) => d.startsWith("2027"));
    expect(in2027.map(([, n]) => n)).toEqual(in2026.map(([, n]) => n));
  });
  it("the Monday holidays all fall on a Monday", () => {
    const mondays = Object.entries(STAT_HOLIDAYS).filter(([, n]) => MONDAYS.includes(n));
    expect(mondays).toHaveLength(10);
    expect(mondays.every(([d]) => dow(d) === 1)).toBe(true);
  });
  it("Good Friday is a Friday", () => {
    expect(dow("2026-04-03")).toBe(5);
    expect(dow("2027-03-26")).toBe(5);
  });
  it("Victoria Day is the Monday before 25 May", () => {
    for (const d of ["2026-05-18", "2027-05-24"]) {
      expect(dow(d)).toBe(1);
      expect(Number(d.slice(8))).toBeGreaterThanOrEqual(18);
      expect(Number(d.slice(8))).toBeLessThanOrEqual(24);
    }
  });
  it("the Friday before Thanksgiving is a long weekend", () => {
    expect(longWeekend("2026-10-09")).toBe("Thanksgiving Day");
  });
  it("so are the Saturday and Sunday", () => {
    expect(longWeekend("2026-10-10")).toBe("Thanksgiving Day");
    expect(longWeekend("2026-10-11")).toBe("Thanksgiving Day");
  });
  it("an ordinary Wednesday is not", () => {
    expect(longWeekend("2026-10-14")).toBeNull();
  });
  it("the eve of a midweek holiday counts too", () => {
    expect(longWeekend("2026-11-10")).toBe("Remembrance Day");
    expect(longWeekend("2026-12-24")).toBe("Christmas Day");
  });
  it("New Year's is seen from the last week of December", () => {
    expect(statHoliday("2027-01-01")).toBe("New Year's Day");
    expect(longWeekend("2026-12-31")).toBe("New Year's Day");
  });
  it("short names read the way people say them", () => {
    expect(shortName("Thanksgiving Day")).toBe("Thanksgiving");
    expect(shortName("Family Day")).toBe("Family Day");
  });
});

describe("dates without a clock", () => {
  it("Vancouver's date turns at its own midnight, not UTC's", () => {
    expect(vancouverToday(new Date("2026-10-09T06:59:00Z"))).toBe("2026-10-08");
    expect(vancouverToday(new Date("2026-10-09T07:01:00Z"))).toBe("2026-10-09");
  });
  it("and in winter, whichever offset the zone database gives Vancouver", () => {
    // UTC-8 under the old rules, UTC-7 if B.C. keeps daylight time all year (newer
    // tzdata). These instants fall on the same side of midnight under both.
    expect(vancouverToday(new Date("2026-12-14T06:30:00Z"))).toBe("2026-12-13");
    expect(vancouverToday(new Date("2026-12-14T09:00:00Z"))).toBe("2026-12-14");
  });
  it("date arithmetic crosses months, years and the clock change", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-08", -1)).toBe("2026-03-07");
    expect(addDays("2026-11-01", 7)).toBe("2026-11-08");
    expect(daysBetween("2026-02-14", "2026-10-05")).toBe(233);
  });
  it("weekday names", () => {
    expect(weekday("2026-12-13")).toBe("Sunday");
  });
  it.each(["2026-02-30", "2026-13-01", "20261001", "2026-1-1", "", "tomorrow"])("%j is not a date", (s) => {
    expect(isIsoDate(s)).toBe(false);
  });
  it("a real date is", () => {
    expect(isIsoDate("2028-02-29")).toBe(true);
  });
  it("clock times", () => {
    expect(hhmm(450)).toBe("07:30");
    expect(hhmm(1290)).toBe("21:30");
  });
});

describe("British Columbia: the Employment Standards Act", () => {
  it("an 8 hour shift pays 7.5, the meal break is off the clock", () => {
    expect(paidMinutes(0, 480)).toBe(450);
  });
  it("a 5 hour shift has no break deducted", () => {
    expect(paidMinutes(0, 300)).toBe(300);
  });
  it("reporting for work pays at least 2 hours", () => {
    expect(paidMinutes(0, 60)).toBe(ESA.minimumPaidMin);
  });
  it("a holiday shift is 1.5 times plus an average day's pay", () => {
    const ord = shiftCost({ startMin: 0, endMin: 480, wageCents: 2000 });
    const hol = shiftCost({ startMin: 0, endMin: 480, wageCents: 2000, stat: true });
    expect(hol.cents).toBe(Math.round(7.5 * 2000 * 1.5) + ord.cents);
    expect(hol.statPremiumCents).toBe(hol.cents - ord.cents);
  });
  it("a salaried manager carries no holiday premium in the rota", () => {
    expect(shiftCost({ startMin: 0, endMin: 480, wageCents: 3000, stat: true, salaried: true }).statPremiumCents).toBe(
      0,
    );
  });
  it("an hour past eight costs 1.5 times for staff", () => {
    expect(shiftCost({ startMin: 0, endMin: 570, wageCents: 2000 }).overtimeCents).toBe(1000);
  });
  it("and nothing extra for a manager, who is outside the overtime rules", () => {
    expect(shiftCost({ startMin: 0, endMin: 570, wageCents: 3000, salaried: true }).overtimeCents).toBe(0);
  });
  it("exactly eight paid hours is not overtime", () => {
    expect(shiftCost({ startMin: 0, endMin: 510, wageCents: 2000 }).overtimeCents).toBe(0);
  });
  it("the baseline skips Labour Day when forecasting a Monday", () => {
    const d = baselineDates("2026-09-14");
    expect(d).not.toContain("2026-09-07");
    expect(d).toHaveLength(4);
  });
});
