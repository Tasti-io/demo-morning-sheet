/**
 * The no-credentials source: yesterday at the four rooms, as the POS would report it.
 *
 * A public demo that depends on a live third-party API is a demo that will one day be
 * broken in front of a prospect, usually the one who mattered. These numbers are
 * invented but internally consistent: ticket sizes match the format, labour tracks
 * hours at plausible BC wages, and the exceptions the sheet flags are real
 * consequences of the data rather than hardcoded badges.
 *
 * The group is fictional on purpose. Using a real operator's name on a public page
 * would be putting words in their mouth.
 */
import { GROUP, OPEN_BY_DOW } from "../../harbour/index.js";
import { addDays, dow, hhmm, type IsoDate, weekday } from "../bc.js";
import type { SheetMeta, SiteDay } from "../sheet.js";
import { SITES, seeded } from "../sites.js";

export interface PosDay {
  sites: SiteDay[];
  meta: SheetMeta;
}

/** Minutes before close of each room's last sale on an ordinary day. */
const LAST_SALE_BEFORE_CLOSE = [9, 48, 2, 13] as const;

/** Yesterday, relative to `today` in Vancouver. Same day in, same numbers out. */
export function loadPos(today: IsoDate): PosDay {
  const day = addDays(today, -1); // the sheet always reports yesterday
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const rnd = seeded(y * 10000 + m * 100 + d);
  const name = weekday(day);

  const sites: SiteDay[] = SITES.map((site, i) => {
    const swing = 0.78 + rnd() * 0.46;
    const orders = Math.round(site.baseOrders * swing);
    const netSales = Math.round(orders * site.ticket * (0.94 + rnd() * 0.12));
    const medianSales = Math.round(site.baseOrders * site.ticket);
    const labourCost = Math.round(netSales * (site.labourRate + (rnd() - 0.5) * 0.06));
    const voids = Math.round(rnd() * 5);
    return {
      id: site.id,
      name: site.name,
      format: site.format,
      weekday: name,
      orders,
      netSales,
      medianSales,
      labourCost,
      labourPct: (labourCost / netSales) * 100,
      voids,
      // One site in the set closes early, because a real morning sheet always has one
      // oddity and a demo where everything is fine teaches the viewer nothing.
      closedEarly: i === 3 && rnd() > 0.45,
      lastSale: null,
      hasLabour: true,
    };
  });

  // The last sale sits a few minutes before that weekday's closing time, the same
  // hours the Tomorrow tab and the Avo venue page show.
  const close = OPEN_BY_DOW[dow(day)]?.[1] ?? 0;
  for (const [i, s] of sites.entries()) {
    s.lastSale = hhmm(close - (s.closedEarly ? 78 : (LAST_SALE_BEFORE_CLOSE[i] ?? 0)));
  }

  return {
    sites,
    meta: { source: "fixtures", sourceLabel: "Sample data", group: GROUP.name, forDate: day, weekday: name },
  };
}
