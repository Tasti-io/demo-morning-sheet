/**
 * The one outside call the page makes: tomorrow's weather for Vancouver, from
 * Open-Meteo. It needs no key, so there is no secret to leak and nothing to bill.
 *
 * Short timeout, and every failure is `null`: if the weather service does not answer,
 * the plan is made without a weather adjustment and the page says so, rather than
 * failing in front of the one prospect who mattered. The reply is untrusted input and
 * is checked for shape before the forecast reads a number from it.
 */
import { z } from "zod";
import type { IsoDate } from "../src/core/bc.js";
import type { Weather } from "../src/core/forecast/weather.js";

export const VANCOUVER = { lat: 49.2827, lon: -123.1207 } as const;
export const WEATHER_TIMEOUT_MS = 2500;

const number = z.number().finite();
const replySchema = z.object({
  daily: z.object({
    time: z.array(z.string()).min(1),
    weather_code: z.array(number.nullable()).min(1),
    temperature_2m_max: z.array(number.nullable()).min(1),
    precipitation_sum: z.array(number.nullable()).optional(),
    precipitation_probability_max: z.array(number.nullable()).optional(),
  }),
});

export function weatherUrl(iso: IsoDate): URL {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(VANCOUVER.lat),
    longitude: String(VANCOUVER.lon),
    timezone: "America/Vancouver",
    daily: "weather_code,temperature_2m_max,precipitation_sum,precipitation_probability_max",
    start_date: iso,
    end_date: iso,
  }).toString();
  return url;
}

/** Parse Open-Meteo's daily reply into the forecast's shape, or null if it is not one. */
export function parseWeather(body: unknown): Weather | null {
  const parsed = replySchema.safeParse(body);
  if (!parsed.success) return null;
  const d = parsed.data.daily;
  const code = d.weather_code[0];
  const tempMaxC = d.temperature_2m_max[0];
  if (code == null || tempMaxC == null) return null;
  return {
    source: "Open-Meteo",
    code,
    tempMaxC,
    precipitationMm: d.precipitation_sum?.[0] ?? 0,
    precipitationChance: d.precipitation_probability_max?.[0] ?? null,
  };
}

export type FetchWeather = (iso: IsoDate) => Promise<Weather | null>;

/** The live fetcher. `fetchImpl` is injected so tests never reach the network. */
export function createWeather({
  fetchImpl = fetch,
  timeoutMs = WEATHER_TIMEOUT_MS,
}: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
} = {}): FetchWeather {
  return async (iso) => {
    try {
      const res = await fetchImpl(weatherUrl(iso), { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) return null;
      return parseWeather(await res.json());
    } catch {
      return null;
    }
  };
}
