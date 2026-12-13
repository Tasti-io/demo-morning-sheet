/**
 * The weather, as the forecast uses it. The fetch lives in server/weather.ts; this is
 * only what a forecast is allowed to read from it and how that reads in words.
 */

export interface Weather {
  source: string;
  /** WMO weather code, as Open-Meteo returns it. */
  code: number;
  tempMaxC: number;
  precipitationMm: number;
  precipitationChance: number | null;
}

/** A plain-words label for a WMO weather code. */
export function sky(code: number): string {
  if (code === 0) return "clear";
  if (code <= 3) return "cloud";
  if (code <= 48) return "fog";
  if (code <= 57) return "drizzle";
  if (code <= 67) return "rain";
  if (code <= 77) return "snow";
  if (code <= 82) return "showers";
  return "thunderstorms";
}

/**
 * Rain that matters to a restaurant: a real amount on the day. Drizzle does not count,
 * whatever its probability, because 0.7 mm does not close a patio and calling it rain
 * on the page (as the first version did on 8 Oct, when the forecast eased from 5.4 mm
 * to 0.7) puts a label next to a cut the weather does not justify. Rain codes only
 * count without an amount when the chance is high, for days too far out to have one.
 */
const RAIN_CODES = new Set([61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
export const WET_MM = 2;

export function isWet(w: Weather | null): boolean {
  if (!w) return false;
  if (w.precipitationMm != null) return w.precipitationMm >= WET_MM;
  return RAIN_CODES.has(w.code) && (w.precipitationChance ?? 0) >= 70;
}

export const isWarm = (w: Weather | null): boolean => !!w && w.tempMaxC >= 24 && (w.precipitationMm ?? 0) < 1;
