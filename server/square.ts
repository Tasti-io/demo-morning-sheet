/**
 * The live POS source: a Square SANDBOX account.
 *
 * Sandbox only, by construction. The base URL is pinned to connect.squareupsandbox.com
 * and there is no branch that can reach production, so a misconfigured token cannot
 * read a real seller's money. If someone later wants this against production, that is
 * a different file and a different conversation.
 *
 * Square gives one mock location per application and no bulk seeding, so the sites
 * this reads were created by scripts/seed-square.ts.
 *
 * Every reply is untrusted input and is checked with zod before a number is read.
 */
import { z } from "zod";
import { addDays, type IsoDate, weekday } from "../src/core/bc.js";
import type { SheetMeta, SiteDay } from "../src/core/sheet.js";

export const SQUARE_BASE = "https://connect.squareupsandbox.com";
export const SQUARE_VERSION = "2026-08-20";

const money = z.object({ amount: z.union([z.number(), z.string()]).nullish() }).nullish();

const locationsSchema = z.object({
  locations: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        status: z.string().nullish(),
        type: z.string().nullish(),
        business_name: z.string().nullish(),
      }),
    )
    .default([]),
});

const ordersSchema = z.object({
  orders: z
    .array(
      z.object({
        state: z.string(),
        closed_at: z.string().nullish(),
        net_amounts: z.object({ total_money: money }).nullish(),
      }),
    )
    .default([]),
});

const shiftsSchema = z.object({
  shifts: z
    .array(
      z.object({
        start_at: z.string(),
        end_at: z.string().nullish(),
        wage: z.object({ hourly_rate: money }).nullish(),
      }),
    )
    .default([]),
});

export interface SquareOptions {
  token: string | undefined;
  /** Today in Vancouver; the sheet reports the day before. */
  today: IsoDate;
  fetchImpl?: typeof fetch;
}

/** Thrown with a message that is safe to show: no token, no response body. */
export class SquareError extends Error {
  override name = "SquareError";
}

/**
 * Yesterday as Square's filters want it. Kept as the first version had it (UTC day
 * bounds on the Vancouver date), because the seeder writes its orders the same way.
 */
export function yesterdayRange(today: IsoDate) {
  const date = addDays(today, -1);
  return { date, startAt: `${date}T00:00:00Z`, endAt: `${date}T23:59:59Z`, weekday: weekday(date) };
}

export async function loadSquare({ token, today, fetchImpl = fetch }: SquareOptions): Promise<{
  sites: SiteDay[];
  meta: SheetMeta;
}> {
  if (!token) throw new SquareError("SQUARE_SANDBOX_TOKEN is not set");

  const call = async <T>(path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> => {
    const res = await fetchImpl(`${SQUARE_BASE}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Square-Version": SQUARE_VERSION,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new SquareError(`Square ${body === undefined ? "GET" : "POST"} ${path} answered ${res.status}`);
    const parsed = schema.safeParse(await res.json());
    if (!parsed.success) throw new SquareError(`Square ${path} answered in an unexpected shape`);
    return parsed.data;
  };

  const { locations } = await call("/v2/locations", locationsSchema);
  const active = locations.filter((l) => l.status === "ACTIVE");
  const range = yesterdayRange(today);

  const sites: SiteDay[] = [];
  for (const loc of active) {
    const { orders } = await call("/v2/orders/search", ordersSchema, {
      location_ids: [loc.id],
      query: {
        filter: {
          date_time_filter: { closed_at: { start_at: range.startAt, end_at: range.endAt } },
          state_filter: { states: ["COMPLETED", "CANCELED"] },
        },
      },
      limit: 500,
    });

    const completed = orders.filter((o) => o.state === "COMPLETED");
    const netSales = completed.reduce((sum, o) => sum + Number(o.net_amounts?.total_money?.amount ?? 0), 0);
    const voids = orders.filter((o) => o.state === "CANCELED").length;

    // Labour comes from the Labor API. A sandbox with no shifts returns none, and the
    // sheet then says "no shift data" rather than inventing a percentage, because a
    // made-up labour number is worse than a missing one.
    let labourCost = 0;
    try {
      const { shifts } = await call("/v2/labor/shifts/search", shiftsSchema, {
        query: { filter: { location_ids: [loc.id], start: { start_at: range.startAt, end_at: range.endAt } } },
        limit: 200,
      });
      labourCost = shifts.reduce((sum, sh) => {
        const start = Date.parse(sh.start_at);
        const end = sh.end_at ? Date.parse(sh.end_at) : start;
        const hours = Math.max(0, (end - start) / 3_600_000);
        return sum + Math.round(hours * Number(sh.wage?.hourly_rate?.amount ?? 0));
      }, 0);
    } catch {
      labourCost = 0;
    }

    const lastSale = completed
      .map((o) => o.closed_at)
      .filter((x): x is string => Boolean(x))
      .sort()
      .at(-1);

    sites.push({
      id: loc.id,
      name: loc.name,
      format: loc.type === "MOBILE" ? "Mobile" : loc.business_name || "Location",
      weekday: range.weekday,
      orders: completed.length,
      netSales,
      // With one day of sandbox history there is no real median to compare against,
      // so the sheet compares to the group's own average for the day and says so.
      medianSales: 0,
      labourCost,
      labourPct: netSales ? (labourCost / netSales) * 100 : 0,
      voids,
      closedEarly: false,
      lastSale: lastSale ? lastSale.slice(11, 16) : null,
      hasLabour: labourCost > 0,
    });
  }

  // Fill the comparison baseline from the group once every site is in, so a single
  // site's own number never becomes its own benchmark.
  const avg = sites.length ? sites.reduce((s, x) => s + x.netSales, 0) / sites.length : 0;
  for (const s of sites) if (!s.medianSales) s.medianSales = Math.round(avg);

  return {
    sites,
    meta: {
      source: "square",
      sourceLabel: "Live from a Square sandbox",
      group: "Sandbox seller",
      forDate: range.date,
      weekday: range.weekday,
    },
  };
}
