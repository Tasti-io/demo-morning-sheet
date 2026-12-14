/**
 * The page's side of the three endpoints. Every answer is checked against a schema
 * before the page draws anything from it: the page does no arithmetic beyond adding up
 * the changes a manager keeps, so the only way a wrong number reaches the screen is a
 * wrong answer, and a wrong shape stops here.
 */
import { z } from "zod";
import type { CostsResponse, SheetResponse, TomorrowResponse } from "../core/responses.js";

const num = z.number();
const date = z.string();

const flag = z.object({
  level: z.enum(["down", "up", "flat"]),
  rule: z.enum(["sales", "labour", "voids", "early"]),
  text: z.string(),
});

export const sheetSchema = z.object({
  source: z.enum(["fixtures", "square"]),
  sourceLabel: z.string(),
  group: z.string(),
  forDate: date,
  weekday: z.string(),
  notice: z.string().nullable(),
  sites: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      format: z.string(),
      weekday: z.string(),
      orders: num,
      netSales: num,
      medianSales: num,
      labourCost: num,
      labourPct: num,
      voids: num,
      closedEarly: z.boolean(),
      lastSale: z.string().nullable(),
      hasLabour: z.boolean(),
      exceptions: z.array(flag),
      vsNormal: num,
    }),
  ),
  needsAttention: z.array(z.string()),
  totals: z.object({
    netSales: num,
    orders: num,
    labourCost: num,
    voids: num,
    labourPct: num,
    avgTicket: num,
    medianSales: num,
  }),
}) satisfies z.ZodType<SheetResponse, unknown>;

const base = z.enum(["kg", "l", "ea"]);
const observation = z.object({
  itemId: z.string(),
  base,
  unitCostCents: num,
  baseQuantity: num,
  packSource: z.enum(["invoice", "catalog"]),
  date,
  supplier: z.string(),
  invoice: z.string(),
  description: z.string(),
  pack: z.string(),
  lineTotalCents: num,
});
const findingBase = {
  itemId: z.string(),
  label: z.string(),
  base,
  baseLabel: z.string(),
  deltaPct: num,
  monthlyImpactCents: num,
};
const supplierPrice = z.object({ supplier: z.string(), unitCostCents: num, qty: num });

export const costsSchema = z.object({
  source: z.literal("fixtures"),
  sourceLabel: z.string(),
  group: z.string(),
  inboxLabel: z.string(),
  asOf: date,
  findings: z.array(
    z.discriminatedUnion("kind", [
      z.object({
        ...findingBase,
        kind: z.enum(["creep", "relief"]),
        level: z.enum(["down", "up"]),
        nowCents: num,
        wasCents: num,
        evidence: z.object({ from: observation, to: observation, recentInvoices: num }),
        menu: z
          .object({
            item: z.string(),
            priceCents: num,
            priceSetOn: date,
            daysStale: num,
            costNowCents: num,
            costWasCents: num,
            addedCostCents: num,
          })
          .nullable(),
      }),
      z.object({
        ...findingBase,
        kind: z.literal("spread"),
        level: z.literal("down"),
        cheap: supplierPrice,
        dear: supplierPrice,
      }),
    ]),
  ),
  review: z.array(
    z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("unmatched"),
        invoice: z.string(),
        supplier: z.string(),
        code: z.string().nullable(),
        description: z.string(),
      }),
      z.object({
        kind: z.literal("no-pack-printed"),
        invoice: z.string(),
        supplier: z.string(),
        code: z.string().nullable(),
        description: z.string(),
        itemId: z.string(),
      }),
      z.object({
        kind: z.literal("unreadable-pack"),
        invoice: z.string(),
        supplier: z.string(),
        description: z.string(),
        pack: z.string(),
      }),
      z.object({
        kind: z.literal("does-not-reconcile"),
        invoice: z.string(),
        supplier: z.string(),
        linesCents: num,
        statedCents: num,
        basis: z.enum(["subtotal", "total"]),
      }),
    ]),
  ),
  totals: z.object({
    monthlyAgainstCents: num,
    monthlyForCents: num,
    monthlyNetCents: num,
    invoicesRead: num,
    linesPriced: num,
    itemsTracked: num,
  }),
  series: z.record(z.string(), z.array(z.object({ date, unitCostCents: num, supplier: z.string() }))),
}) satisfies z.ZodType<CostsResponse, unknown>;

const role = z.enum([
  "server",
  "bartender",
  "barista",
  "host",
  "runner",
  "sous-chef",
  "cook",
  "prep",
  "dish",
  "manager",
]);
const siteId = z.enum(["harbour", "lonsdale", "oakridge", "langley"]);
const span = z.object({ start: num, end: num });

export const tomorrowSchema = z.object({
  date,
  weekday: z.string(),
  stat: z.string().nullable(),
  today: date,
  days: z.array(date),
  dayTags: z.record(z.string(), z.string()),
  weather: z
    .object({
      source: z.string(),
      code: num,
      tempMaxC: num,
      precipitationMm: num,
      precipitationChance: num.nullable(),
      sky: z.string(),
    })
    .nullable(),
  notice: z.string().nullable(),
  sites: z.array(
    z.object({
      id: siteId,
      name: z.string(),
      format: z.string(),
      hours: z.tuple([z.string(), z.string()]),
      forecast: z.object({
        orders: num,
        salesCents: num,
        usualOrders: num,
        baselineOrders: num,
        rotaOrders: num,
        baselineDates: z.array(date),
        adjustments: z.array(
          z.object({
            kind: z.enum(["calendar", "weather"]),
            key: z.enum(["rain", "warm", "eve", "stat"]),
            label: z.string(),
            factor: num,
            why: z.string(),
          }),
        ),
      }),
      lead: role,
      chart: z.array(z.object({ t: num, orders: num, before: num, after: num })),
      changes: z.array(
        z.object({
          id: z.string(),
          type: z.enum(["add", "later", "earlier", "drop"]),
          role,
          who: z.string(),
          borrowed: siteId.nullable(),
          from: span.nullable(),
          to: span.nullable(),
          reason: z.string(),
          deltaMin: num,
          deltaCents: num,
          cap: z.array(z.object({ from: num, to: num, d: num })),
        }),
      ),
      gaps: z.array(z.object({ role, start: num, end: num, text: z.string() })),
      rules: z.array(z.object({ role, start: num, end: num, overtimeCents: num, text: z.string() })),
      shifts: z.array(
        z.object({
          role,
          start: num,
          end: num,
          paidMin: num,
          mealBreak: z.boolean(),
          costCents: num,
          who: z.string(),
          borrowed: siteId.nullable(),
          origin: z.enum(["rota", "moved", "add"]),
        }),
      ),
      unfilledUsual: z.array(z.object({ role, start: num, end: num })),
      usual: z.object({ paidMin: num, cents: num, pct: num }),
      proposed: z.object({ paidMin: num, cents: num, pct: num, statPremiumCents: num }),
      statOffCents: num,
    }),
  ),
  totals: z.object({
    orders: num,
    salesCents: num,
    changes: num,
    usualCents: num,
    proposedCents: num,
    usualPaidMin: num,
    proposedPaidMin: num,
    usualPct: num,
    proposedPct: num,
    statPremiumCents: num,
    statOffCents: num,
    unfilledUsual: num,
  }),
}) satisfies z.ZodType<TomorrowResponse, unknown>;

async function get<T>(url: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal: signal ?? null });
  if (!res.ok) throw new Error(`request failed (${res.status})`);
  const parsed = schema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new Error("the server answered in a shape this page does not know");
  return parsed.data;
}

export const fetchSheet = (signal?: AbortSignal) => get("/api/sheet", sheetSchema, signal);
export const fetchCosts = (signal?: AbortSignal) => get("/api/costs", costsSchema, signal);
export const fetchTomorrow = (date: string | null, signal?: AbortSignal) =>
  get(`/api/tomorrow${date ? `?date=${encodeURIComponent(date)}` : ""}`, tomorrowSchema, signal);
