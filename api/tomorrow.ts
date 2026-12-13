/**
 * GET /api/tomorrow?date=YYYY-MM-DD: tomorrow's rota, proposed from tomorrow's demand.
 *
 * Defaults to tomorrow in Vancouver and accepts any of the next seven days, so a
 * visitor can step onto the long weekend or the holiday and watch the plan change.
 *
 * The weather is real (server/weather.ts, Open-Meteo, no key) and is the one outside
 * call on this page, so it has a short timeout and a fallback: if it does not answer,
 * or DEMO_LIVE_WEATHER=false, the plan is made without a weather adjustment and the
 * page says so. No model is called anywhere in this request.
 */
import { z } from "zod";
import { type Env, json, methodNotAllowed } from "../server/http.js";
import { createWeather, type FetchWeather } from "../server/weather.js";
import { addDays, isIsoDate, longWeekend, shortName, statHoliday, vancouverToday } from "../src/core/bc.js";
import { plan } from "../src/core/forecast/plan.js";
import { sky } from "../src/core/forecast/weather.js";
import type { TomorrowResponse } from "../src/core/responses.js";

export interface Deps {
  env: () => Env;
  now: () => Date;
  weather: FetchWeather;
}

export const NOTICE = {
  noAnswer: "The weather service did not answer, so this plan has no weather adjustment.",
  off: "Live weather is switched off, so this plan has no weather adjustment.",
} as const;

const dateSchema = z.string().refine(isIsoDate);

export function createHandler(deps: Deps) {
  return async function handle(request: Request): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed();
    const today = vancouverToday(deps.now());
    const days = Array.from({ length: 7 }, (_, k) => addDays(today, k + 1));
    const asked = dateSchema.safeParse(new URL(request.url).searchParams.get("date"));
    const iso = asked.success && days.includes(asked.data) ? asked.data : (days[0] ?? today);

    const live = deps.env().DEMO_LIVE_WEATHER !== "false";
    const weather = live ? await deps.weather(iso) : null;
    const body: TomorrowResponse = {
      ...plan(iso, weather),
      today,
      days,
      // A short tag for the day picker, so the holiday and the long weekend are visible
      // before anyone clicks on them.
      dayTags: Object.fromEntries(
        days.flatMap((d) => {
          const stat = statHoliday(d);
          const tag = stat ? shortName(stat) : longWeekend(d) ? "long weekend" : null;
          return tag ? [[d, tag]] : [];
        }),
      ),
      weather: weather ? { ...weather, sky: sky(weather.code) } : null,
      notice: weather ? null : live ? NOTICE.noAnswer : NOTICE.off,
    };

    // Cached at the edge for 15 minutes, never in the browser. The weather moves during
    // the day, and stale-while-revalidate in a browser would show a visitor the previous
    // plan while it quietly fetched the next one: a stale forecast on a page about
    // forecasting is its own argument against the product.
    return json(body, {
      headers: {
        "cache-control": "public, max-age=0, must-revalidate",
        "cdn-cache-control": "public, s-maxage=900, stale-while-revalidate=3600",
      },
    });
  };
}

const handle = createHandler({ env: () => process.env, now: () => new Date(), weather: createWeather() });

export function GET(request: Request): Promise<Response> {
  return handle(request);
}
