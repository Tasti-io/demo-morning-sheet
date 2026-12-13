import { describe, expect, it, vi } from "vitest";
import { loadSquare, SQUARE_BASE, SquareError, yesterdayRange } from "./square.js";

type Route = (path: string, body: unknown) => unknown;

function fakeSquare(route: Route) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const path = url.slice(SQUARE_BASE.length);
    const out = route(path, init.body ? JSON.parse(String(init.body)) : undefined);
    if (out instanceof Response) return out;
    return new Response(JSON.stringify(out));
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const locations = {
  locations: [
    { id: "A", name: "Harbour Street", status: "ACTIVE" },
    { id: "B", name: "Lonsdale", status: "ACTIVE" },
    { id: "X", name: "Closed room", status: "INACTIVE" },
  ],
};

const happy: Route = (path, body) => {
  if (path === "/v2/locations") return locations;
  const loc =
    (body as { location_ids?: string[]; query?: { filter?: { location_ids?: string[] } } }).location_ids?.[0] ??
    (body as { query: { filter: { location_ids: string[] } } }).query.filter.location_ids[0];
  if (path === "/v2/orders/search")
    return {
      orders: [
        {
          state: "COMPLETED",
          closed_at: "2026-12-12T20:10:00Z",
          net_amounts: { total_money: { amount: loc === "A" ? 120000 : 50000 } },
        },
        { state: "COMPLETED", closed_at: "2026-12-12T21:48:00Z", net_amounts: { total_money: { amount: 30000 } } },
        { state: "CANCELED" },
      ],
    };
  if (path === "/v2/labor/shifts/search")
    return loc === "A"
      ? {
          shifts: [
            {
              start_at: "2026-12-12T15:00:00Z",
              end_at: "2026-12-12T23:00:00Z",
              wage: { hourly_rate: { amount: 2000 } },
            },
          ],
        }
      : { shifts: [] };
  return new Response("{}", { status: 404 });
};

describe("the Square sandbox source", () => {
  it("is pinned to the sandbox", () => {
    expect(SQUARE_BASE).toBe("https://connect.squareupsandbox.com");
  });
  it("yesterday is the day before today in Vancouver", () => {
    expect(yesterdayRange("2026-12-13")).toMatchObject({
      date: "2026-12-12",
      weekday: "Saturday",
      startAt: "2026-12-12T00:00:00Z",
    });
  });
  it("refuses to start without a token, and never calls out", async () => {
    const { fetchImpl } = fakeSquare(happy);
    await expect(loadSquare({ token: undefined, today: "2026-12-13", fetchImpl })).rejects.toThrow(SquareError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("reads active locations into the sheet's shape", async () => {
    const { fetchImpl, calls } = fakeSquare(happy);
    const { sites, meta } = await loadSquare({ token: "sandbox-token", today: "2026-12-13", fetchImpl });
    expect(sites.map((s) => s.name)).toEqual(["Harbour Street", "Lonsdale"]);
    const [a, b] = sites;
    expect(a).toMatchObject({
      orders: 2,
      netSales: 150000,
      voids: 1,
      lastSale: "21:48",
      labourCost: 16000,
      hasLabour: true,
    });
    expect(b).toMatchObject({ netSales: 80000, labourCost: 0, hasLabour: false });
    expect(meta).toMatchObject({ source: "square", forDate: "2026-12-12" });
    expect(calls.every((c) => c.url.startsWith(SQUARE_BASE))).toBe(true);
    expect(new Headers(calls[0]?.init.headers).get("authorization")).toBe("Bearer sandbox-token");
  });
  it("with no history, each site is compared with the group's average for the day", async () => {
    const { fetchImpl } = fakeSquare(happy);
    const { sites } = await loadSquare({ token: "t", today: "2026-12-13", fetchImpl });
    expect(sites.every((s) => s.medianSales === 115000)).toBe(true);
  });
  it("an error answer becomes a message that is safe to show", async () => {
    const { fetchImpl } = fakeSquare(() => new Response("secret internals", { status: 401 }));
    const err = await loadSquare({ token: "t", today: "2026-12-13", fetchImpl }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SquareError);
    expect(String((err as Error).message)).toBe("Square GET /v2/locations answered 401");
  });
  it("a reply in the wrong shape is refused, not read", async () => {
    const { fetchImpl } = fakeSquare(() => ({ locations: "nope" }));
    await expect(loadSquare({ token: "t", today: "2026-12-13", fetchImpl })).rejects.toThrow(/unexpected shape/);
  });
  it("a failing labour call leaves labour unknown instead of failing the sheet", async () => {
    const { fetchImpl } = fakeSquare((path, body) =>
      path === "/v2/labor/shifts/search" ? new Response("{}", { status: 500 }) : happy(path, body),
    );
    const { sites } = await loadSquare({ token: "t", today: "2026-12-13", fetchImpl });
    expect(sites.every((s) => s.hasLabour === false && s.labourCost === 0)).toBe(true);
  });
});
