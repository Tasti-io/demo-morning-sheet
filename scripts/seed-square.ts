/**
 * Seed a Square SANDBOX account with a believable four-site operator.
 *
 * Square ships one mock location per application and offers no bulk import, so the
 * only way to get a multi-site sandbox is to build it through the API. This script does
 * that: it adds the missing locations, then writes a day of orders and labour shifts
 * across all of them.
 *
 * Sandbox only. The base URL is pinned (server/square.ts) and there is no production
 * branch, so this cannot write into a real seller's account even if handed the wrong
 * token.
 *
 *   SQUARE_SANDBOX_TOKEN=... npm run seed
 *   SQUARE_SANDBOX_TOKEN=... npm run seed:dry
 */
import { SQUARE_BASE, SQUARE_VERSION } from "../server/square.js";
import { SITES } from "../src/core/sites.js";

const TOKEN = process.env.SQUARE_SANDBOX_TOKEN;
const DRY = process.argv.includes("--dry-run");

if (!TOKEN) {
  console.error("SQUARE_SANDBOX_TOKEN is not set.");
  console.error("Developer Console -> your app -> Sandbox -> Access token.");
  process.exit(1);
}
if (TOKEN.startsWith("EAAA") && !TOKEN.includes("sandbox") && !DRY) {
  // Square sandbox tokens are prefixed EAAAl..., production EAAAE.... A weak signal, so
  // it warns rather than blocks; the base URL is sandbox-only either way.
  console.warn("! That token does not look like a sandbox token. The base URL is sandbox-only,");
  console.warn("! so a production token will simply fail to authenticate. Nothing can reach production.");
}

/** Invented street addresses, so the sandbox has four rooms in four places. */
const ADDRESS: Record<string, { address: string; locality: string }> = {
  harbour: { address: "12 Mooring Lane", locality: "Vancouver" },
  lonsdale: { address: "140 Ferry Row", locality: "North Vancouver" },
  oakridge: { address: "3 Market Hall Way", locality: "Vancouver" },
  langley: { address: "88 Orchard Bend", locality: "Langley" },
};

/** Staff on the day and their hourly rate, per room. */
const CREW: Record<string, { staff: number; hourly: number }> = {
  harbour: { staff: 9, hourly: 2100 },
  lonsdale: { staff: 6, hourly: 2000 },
  oakridge: { staff: 5, hourly: 1950 },
  langley: { staff: 7, hourly: 2000 },
};

interface Location {
  id: string;
  name: string;
  version?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let calls = 0;

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  calls += 1;
  // Square's sandbox rate limit is generous but not infinite, and a seeder that trips it
  // leaves the account half-built, which is worse than a slow seeder.
  if (calls % 20 === 0) await sleep(1000);
  const res = await fetch(`${SQUARE_BASE}${path}`, {
    method: init.method ?? "GET",
    headers: { "Square-Version": SQUARE_VERSION, Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const body = (await res.json().catch(() => ({}))) as T;
  if (!res.ok)
    throw new Error(`${init.method ?? "GET"} ${path} -> ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

const uid = () => `tasti-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

async function ensureLocations(): Promise<Location[]> {
  const { locations = [] } = DRY ? { locations: [] } : await api<{ locations?: Location[] }>("/v2/locations");
  const existing = new Map(locations.map((l) => [l.name, l]));
  const out: Location[] = [];

  for (const site of SITES) {
    const found = existing.get(site.name);
    if (found) {
      out.push(found);
      console.log(`  = ${site.name} (already there)`);
      continue;
    }
    if (DRY) {
      console.log(`  + ${site.name} (would create)`);
      out.push({ id: `DRY-${site.harbourId}`, name: site.name });
      continue;
    }
    const where = ADDRESS[site.harbourId] ?? { address: "1 Main St", locality: "Vancouver" };
    try {
      const { location } = await api<{ location: Location }>("/v2/locations", {
        method: "POST",
        body: {
          location: {
            name: site.name,
            address: {
              address_line_1: where.address,
              locality: where.locality,
              administrative_district_level_1: "BC",
              country: "CA",
            },
            timezone: "America/Vancouver",
            status: "ACTIVE",
          },
        },
      });
      out.push(location);
      console.log(`  + ${site.name}`);
    } catch (err) {
      // Some sandbox accounts cap location count. Say so plainly and keep what we have.
      console.warn(`  ! could not create ${site.name}: ${String((err as Error).message).slice(0, 160)}`);
    }
  }
  return out;
}

function yesterdayAt(hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

async function seedDay(locations: Location[]) {
  for (const loc of locations) {
    const site = SITES.find((s) => s.name === loc.name);
    const p = site
      ? { orders: site.baseOrders, ticket: site.ticket, ...(CREW[site.harbourId] ?? { staff: 4, hourly: 2000 }) }
      : { orders: 120, ticket: 1500, staff: 4, hourly: 2000 };
    // A seeded demo does not need 400 real orders to look right; it needs enough that
    // the totals are plausible. Each written order carries a share of the day so the
    // sheet's arithmetic still lands on the profile's day.
    const WRITE = 24;
    const perOrder = Math.round((p.orders * p.ticket) / WRITE);

    console.log(`  ${loc.name}: ${WRITE} orders (~${p.orders} orders worth), ${p.staff} shifts`);
    if (DRY) continue;

    for (let i = 0; i < WRITE; i += 1) {
      const amount = Math.max(500, Math.round(perOrder * (0.8 + Math.random() * 0.4)));
      const { order } = await api<{ order: { id: string; version: number } }>("/v2/orders", {
        method: "POST",
        body: {
          idempotency_key: uid(),
          order: {
            location_id: loc.id,
            line_items: [{ name: "Day trade", quantity: "1", base_price_money: { amount, currency: "CAD" } }],
            state: "OPEN",
          },
        },
      });
      await api(`/v2/orders/${order.id}/pay`, {
        method: "POST",
        body: { idempotency_key: uid(), payment_ids: [] },
      }).catch(async () => {
        // Paying with no payment ids is rejected on some sandbox configurations; closing
        // the order directly still produces a COMPLETED order to read.
        await api(`/v2/orders/${order.id}`, {
          method: "PUT",
          body: { idempotency_key: uid(), order: { location_id: loc.id, version: order.version, state: "COMPLETED" } },
        }).catch(() => {});
      });
    }

    for (let s = 0; s < p.staff; s += 1) {
      await api("/v2/labor/shifts", {
        method: "POST",
        body: {
          idempotency_key: uid(),
          shift: {
            location_id: loc.id,
            start_at: yesterdayAt(10 + (s % 3) * 2, 0),
            end_at: yesterdayAt(17 + (s % 3) * 2, 30),
            wage: { title: "Team", hourly_rate: { amount: p.hourly, currency: "CAD" } },
          },
        },
      }).catch((err: Error) => console.warn(`    ! shift skipped: ${String(err.message).slice(0, 120)}`));
    }
  }
}

console.log(DRY ? "DRY RUN: nothing will be written\n" : "Seeding Square sandbox\n");
try {
  console.log("Locations:");
  const locations = await ensureLocations();
  if (!locations.length) {
    console.error("\nNo locations available. Nothing to seed.");
    process.exit(1);
  }
  console.log("\nYesterday's trade:");
  await seedDay(locations);
  console.log(`\nDone. ${calls} API calls.`);
  console.log("Point the demo at it with DEMO_SOURCE=square.");
} catch (err) {
  console.error("\nFailed:", (err as Error).message);
  process.exit(1);
}
