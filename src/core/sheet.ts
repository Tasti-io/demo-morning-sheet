/**
 * The morning sheet: yesterday across every site, and the one function that builds it.
 *
 * This is deliberately the whole product: a multi-site operator does not need a
 * dashboard, they need the one page they would otherwise assemble by hand before
 * opening. Everything here answers "what do I need to know before I start".
 *
 * The source is swappable. The sample runs with no credentials at all so the demo can
 * never break in front of a prospect; a Square sandbox produces the same shape
 * (server/square.ts). The sheet does not care where the numbers came from, and
 * neither does the buyer.
 */
import { formatPct } from "./money.js";

/** One site's yesterday, as any source produces it. Money in integer cents. */
export interface SiteDay {
  id: string;
  name: string;
  format: string;
  weekday: string;
  orders: number;
  netSales: number;
  /** What this site usually does on this weekday: its own four-week median. */
  medianSales: number;
  labourCost: number;
  labourPct: number;
  voids: number;
  closedEarly: boolean;
  /** "21:48", or null when the source has no completed sale. */
  lastSale: string | null;
  /** False when the source had no shift data, so labour is unknown rather than zero. */
  hasLabour: boolean;
}

export type Level = "down" | "up" | "flat";
export interface Flag {
  level: Level;
  /** Which rule raised it, for the page's status dot and for tests. */
  rule: "sales" | "labour" | "voids" | "early";
  text: string;
}

/** Every threshold the sheet applies, in one place so it can be argued with. */
export const SHEET_RULES = {
  salesDownPct: 0.18,
  salesUpPct: 0.22,
  labourPct: 34,
  minVoids: 3,
  voidRate: 0.04,
} as const;

/**
 * A flag is a site that moved against ITS OWN normal, not against the group.
 * Comparing a 90-seat room to a kiosk tells you nothing; comparing a room to its own
 * four-week median for the same weekday tells you where to look first. That
 * distinction is the entire difference between a report and a useful report.
 */
export function exceptions(site: SiteDay): Flag[] {
  const out: Flag[] = [];
  const vsNormal = site.medianSales ? (site.netSales - site.medianSales) / site.medianSales : 0;

  if (vsNormal <= -SHEET_RULES.salesDownPct) {
    out.push({
      level: "down",
      rule: "sales",
      text: `${formatPct(Math.abs(vsNormal) * 100)} below its own ${site.weekday} median`,
    });
  } else if (vsNormal >= SHEET_RULES.salesUpPct) {
    out.push({ level: "up", rule: "sales", text: `${formatPct(vsNormal * 100)} above its own ${site.weekday} median` });
  }

  // Labour is the number that quietly eats a week, so it gets its own threshold
  // rather than hiding inside a sales comparison.
  if (site.hasLabour && site.labourPct >= SHEET_RULES.labourPct) {
    out.push({ level: "down", rule: "labour", text: `labour at ${formatPct(site.labourPct)} of sales` });
  }

  // Voids are only interesting as a rate. Three voids in a 600-cover day is noise;
  // three in a 40-cover day is a conversation with a manager.
  const voidRate = site.voids / Math.max(site.orders, 1);
  if (site.voids >= SHEET_RULES.minVoids && voidRate >= SHEET_RULES.voidRate) {
    out.push({ level: "down", rule: "voids", text: `${site.voids} voids on ${site.orders} orders` });
  }

  if (site.closedEarly) out.push({ level: "flat", rule: "early", text: "last sale well before closing time" });

  return out;
}

export type SheetSource = "fixtures" | "square";

export interface SheetMeta {
  source: SheetSource;
  sourceLabel: string;
  group: string;
  /** The day the sheet reports: yesterday. */
  forDate: string;
  weekday: string;
}

export interface SheetSite extends SiteDay {
  exceptions: Flag[];
  /** Net sales against this site's own median, as a share: -0.2 is 20% below. */
  vsNormal: number;
}

export interface Sheet extends SheetMeta {
  notice: string | null;
  sites: SheetSite[];
  needsAttention: string[];
  totals: {
    netSales: number;
    orders: number;
    labourCost: number;
    voids: number;
    labourPct: number;
    avgTicket: number;
    medianSales: number;
  };
}

export function buildSheet(sites: readonly SiteDay[], meta: SheetMeta, notice: string | null = null): Sheet {
  const withFlags: SheetSite[] = sites.map((s) => ({
    ...s,
    exceptions: exceptions(s),
    vsNormal: s.medianSales ? (s.netSales - s.medianSales) / s.medianSales : 0,
  }));
  const needsAttention = withFlags.filter((s) => s.exceptions.some((e) => e.level === "down"));

  const totals = withFlags.reduce(
    (acc, s) => ({
      netSales: acc.netSales + s.netSales,
      orders: acc.orders + s.orders,
      labourCost: acc.labourCost + s.labourCost,
      voids: acc.voids + s.voids,
      medianSales: acc.medianSales + s.medianSales,
    }),
    { netSales: 0, orders: 0, labourCost: 0, voids: 0, medianSales: 0 },
  );

  return {
    ...meta,
    notice,
    sites: withFlags,
    needsAttention: needsAttention.map((s) => s.name),
    totals: {
      ...totals,
      labourPct: totals.netSales ? (totals.labourCost / totals.netSales) * 100 : 0,
      avgTicket: totals.orders ? totals.netSales / totals.orders : 0,
    },
  };
}
