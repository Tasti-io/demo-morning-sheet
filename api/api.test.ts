/**
 * The three functions, end to end, with the clock, the weather and Square injected.
 * No network: every outside call is a stub per test.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SquareError } from "../server/square.js";
import type { Weather } from "../src/core/forecast/weather.js";
import type { TomorrowResponse } from "../src/core/responses.js";
import type { Sheet } from "../src/core/sheet.js";
import { createHandler as costsHandler } from "./costs.js";
import { createHandler as sheetHandler } from "./sheet.js";
import { NOTICE, createHandler as tomorrowHandler } from "./tomorrow.js";

// 13 Dec 2026, 09:00 in Vancouver.
const NOW = new Date("2026-12-13T17:00:00Z");
const now = () => NOW;
const get = (handle: (r: Request) => Promise<Response>, url: string, method = "GET") =>
  handle(new Request(`http://localhost${url}`, { method }));
const RAIN: Weather = { source: "Open-Meteo", code: 63, tempMaxC: 8, precipitationMm: 9.4, precipitationChance: 90 };

describe("/api/sheet", () => {
  const square = vi.fn(async () => {
    throw new SquareError("SQUARE_SANDBOX_TOKEN is not set");
  });
  const handle = sheetHandler({ env: () => ({}), now, square });

  it("serves yesterday from the sample by default, without touching Square", async () => {
    const res = await get(handle, "/api/sheet");
    const body = (await res.json()) as Sheet;
    expect(res.status).toBe(200);
    expect(body.source).toBe("fixtures");
    expect(body.forDate).toBe("2026-12-12");
    expect(body.sites).toHaveLength(4);
    expect(body.notice).toBeNull();
    expect(square).not.toHaveBeenCalled();
  });
  it("is cached at the edge", async () => {
    const res = await get(handle, "/api/sheet");
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=300/);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
  });
  it("asks Square when asked, and falls back to the sample with the reason", async () => {
    const body = (await (await get(handle, "/api/sheet?source=square")).json()) as Sheet;
    expect(square).toHaveBeenCalledWith(expect.objectContaining({ today: "2026-12-13" }));
    expect(body.source).toBe("fixtures");
    expect(body.notice).toBe("Square sandbox unavailable (SQUARE_SANDBOX_TOKEN is not set), showing sample data.");
  });
  it("an unexpected failure is reported without its internals", async () => {
    const h = sheetHandler({
      env: () => ({}),
      now,
      square: async () => Promise.reject(new Error("socket hang up at 10.0.0.4")),
    });
    const body = (await (await get(h, "/api/sheet?source=square")).json()) as Sheet;
    expect(body.notice).toBe("Square sandbox unavailable (it did not answer), showing sample data.");
  });
  it("DEMO_SOURCE=square makes Square the default", async () => {
    const live = vi.fn(async () => ({
      sites: [],
      meta: {
        source: "square" as const,
        sourceLabel: "Live from a Square sandbox",
        group: "Sandbox seller",
        forDate: "2026-12-12",
        weekday: "Saturday",
      },
    }));
    const h = sheetHandler({ env: () => ({ DEMO_SOURCE: "square", SQUARE_SANDBOX_TOKEN: "t" }), now, square: live });
    const body = (await (await get(h, "/api/sheet")).json()) as Sheet;
    expect(live).toHaveBeenCalledWith({ token: "t", today: "2026-12-13" });
    expect(body.source).toBe("square");
  });
  it("an unknown source is the sample", async () => {
    const body = (await (await get(handle, "/api/sheet?source=production")).json()) as Sheet;
    expect(body.source).toBe("fixtures");
  });
  it("other methods are refused", async () => {
    expect((await get(handle, "/api/sheet", "POST")).status).toBe(405);
  });
});

describe("/api/costs", () => {
  const handle = costsHandler({ now });
  it("serves the findings and the review list as of today in Vancouver", async () => {
    const body = (await (await get(handle, "/api/costs")).json()) as {
      asOf: string;
      findings: { kind: string }[];
      review: unknown[];
      totals: { invoicesRead: number };
    };
    expect(body.asOf).toBe("2026-12-13");
    expect(body.findings.map((f) => f.kind).sort()).toEqual(["creep", "relief", "spread"]);
    expect(body.review).toHaveLength(3);
    expect(body.totals.invoicesRead).toBeGreaterThan(50);
  });
  it("other methods are refused", async () => {
    expect((await get(handle, "/api/costs", "DELETE")).status).toBe(405);
  });
});

describe("/api/tomorrow", () => {
  const weather = vi.fn(async () => RAIN);
  const handle = tomorrowHandler({ env: () => ({}), now, weather });
  const read = async (url: string, h = handle) => (await (await get(h, url)).json()) as TomorrowResponse;

  it("plans tomorrow in Vancouver by default, with the weather", async () => {
    const body = await read("/api/tomorrow");
    expect(body.today).toBe("2026-12-13");
    expect(body.date).toBe("2026-12-14");
    expect(body.days).toHaveLength(7);
    expect(body.weather).toMatchObject({ precipitationMm: 9.4, sky: "rain" });
    expect(body.notice).toBeNull();
    expect(body.sites[0]?.forecast.adjustments.some((a) => a.key === "rain")).toBe(true);
    expect(weather).toHaveBeenCalledWith("2026-12-14");
  });
  it("any of the next seven days can be asked for", async () => {
    expect((await read("/api/tomorrow?date=2026-12-20")).date).toBe("2026-12-20");
  });
  it.each(["2026-12-13", "2026-12-21", "2026-02-30", "garbage", "2026-12-14T00:00"])(
    "%j falls back to tomorrow",
    async (d) => {
      expect((await read(`/api/tomorrow?date=${encodeURIComponent(d)}`)).date).toBe("2026-12-14");
    },
  );
  it("tags the holiday and the long weekend in the day picker", async () => {
    const h = tomorrowHandler({ env: () => ({}), now: () => new Date("2026-12-20T17:00:00Z"), weather });
    const body = await read("/api/tomorrow", h);
    expect(body.dayTags).toEqual({ "2026-12-24": "long weekend", "2026-12-25": "Christmas Day" });
  });
  it("no weather answer: the plan is made without it, and says so", async () => {
    const h = tomorrowHandler({ env: () => ({}), now, weather: async () => null });
    const body = await read("/api/tomorrow", h);
    expect(body.weather).toBeNull();
    expect(body.notice).toBe(NOTICE.noAnswer);
    expect(body.sites.every((s) => s.forecast.adjustments.every((a) => a.kind !== "weather"))).toBe(true);
  });
  it("DEMO_LIVE_WEATHER=false never calls out", async () => {
    const off = vi.fn(async () => RAIN);
    const h = tomorrowHandler({ env: () => ({ DEMO_LIVE_WEATHER: "false" }), now, weather: off });
    const body = await read("/api/tomorrow", h);
    expect(off).not.toHaveBeenCalled();
    expect(body.notice).toBe(NOTICE.off);
  });
  it("cached at the edge, never in the browser", async () => {
    const res = await get(handle, "/api/tomorrow");
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    expect(res.headers.get("cdn-cache-control")).toMatch(/s-maxage=900/);
  });
  it("other methods are refused", async () => {
    expect((await get(handle, "/api/tomorrow", "PUT")).status).toBe(405);
  });
});

const root = path.resolve(import.meta.dirname, "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
const sources = (dir: string) =>
  readdirSync(path.join(root, dir), { recursive: true })
    .map(String)
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"))
    .map((f) => path.join(dir, f));

describe("the design rules hold in the code", () => {
  const requestPath = [
    "api/sheet.ts",
    "api/costs.ts",
    "api/tomorrow.ts",
    "server/http.ts",
    "server/square.ts",
    "server/weather.ts",
  ];
  const core = sources("src/core");

  it("no model in the request path: nothing a page request runs imports the model call", () => {
    for (const f of [...requestPath, ...core]) {
      expect(read(f)).not.toMatch(/from "[^"]*anthropic[^"]*"/);
      expect(read(f)).not.toMatch(/api\.anthropic\.com/);
    }
  });
  it("the core has no clock, no network, no environment and no randomness", () => {
    const src = core.map(read).join("\n");
    expect(src).not.toMatch(/Date\.now|new Date\(\)|fetch\(|process\.env|Math\.random/);
  });
  it("the core imports nothing outside itself and the Harbour data", () => {
    for (const f of core)
      for (const [, spec] of read(f).matchAll(/from "([^"]+)"/g)) {
        const target = path.resolve(path.dirname(path.join(root, f)), spec ?? "");
        expect(
          target.startsWith(path.join(root, "src/core")) || target.startsWith(path.join(root, "src/harbour")),
        ).toBe(true);
      }
  });
  it("function code imports with explicit .js extensions, as Vercel needs", () => {
    for (const f of [...requestPath, ...core, "server/anthropic.ts"])
      for (const [, spec] of read(f).matchAll(/from "(\.[^"]+)"/g)) expect(spec).toMatch(/\.js$/);
  });
  it("the Square source has no way to production", () => {
    expect(read("server/square.ts")).not.toMatch(/connect\.squareup\.com/);
    expect(read("scripts/seed-square.ts")).not.toMatch(/connect\.squareup\.com/);
  });
  it("nothing logs in the request path", () => {
    expect(requestPath.map(read).join("\n")).not.toMatch(/console\.(log|info|warn|error|debug)/);
  });
});

describe("the words", () => {
  const page = [read("index.html"), ...sources("src/app").map(read), ...sources("src/ui").map(read)].join("\n");
  const api = [...sources("api"), ...sources("server"), ...sources("src/core")].map(read).join("\n");
  const EM = String.fromCharCode(0x2014);

  it("no em dashes on the page", () => {
    expect(page.includes(EM)).toBe(false);
  });
  it("no em dashes in anything the API can say", () => {
    expect(api.includes(EM)).toBe(false);
  });
  it("no em dashes in the README or the docs", () => {
    expect(read("README.md").includes(EM)).toBe(false);
    expect(read("docs/architecture.md").includes(EM)).toBe(false);
  });
  it("the page names the invented group", () => {
    expect(page).toMatch(/Harbour (&amp;|&) Co/);
  });
  it("the page says approving sends nothing", () => {
    expect(page).toMatch(/nothing is sent/i);
  });
  it("the page is indexable", () => {
    expect(read("index.html")).not.toMatch(/noindex/);
  });
});
