import { describe, expect, it, vi } from "vitest";
import { createWeather, parseWeather, weatherUrl } from "./weather.js";

const reply = {
  daily: {
    time: ["2026-12-14"],
    weather_code: [63],
    temperature_2m_max: [7.4],
    precipitation_sum: [11.2],
    precipitation_probability_max: [95],
  },
};
const answering = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("the weather fetch", () => {
  it("asks Open-Meteo for Vancouver, for that one day", () => {
    const url = weatherUrl("2026-12-14");
    expect(url.hostname).toBe("api.open-meteo.com");
    expect(url.searchParams.get("start_date")).toBe("2026-12-14");
    expect(url.searchParams.get("end_date")).toBe("2026-12-14");
    expect(url.searchParams.get("timezone")).toBe("America/Vancouver");
  });
  it("reads a good reply", async () => {
    expect(await createWeather({ fetchImpl: answering(reply) })("2026-12-14")).toEqual({
      source: "Open-Meteo",
      code: 63,
      tempMaxC: 7.4,
      precipitationMm: 11.2,
      precipitationChance: 95,
    });
  });
  it("a missing amount reads as no rain, not as an error", () => {
    expect(parseWeather({ daily: { ...reply.daily, precipitation_sum: [null] } })?.precipitationMm).toBe(0);
  });
  it.each([
    ["an error status", answering(reply, 503)],
    ["a reply in another shape", answering({ hourly: {} })],
    ["an empty day", answering({ daily: { ...reply.daily, weather_code: [null] } })],
    ["no network", vi.fn(async () => Promise.reject(new Error("offline"))) as unknown as typeof fetch],
    ["a timeout", vi.fn(async () => Promise.reject(new DOMException("t", "TimeoutError"))) as unknown as typeof fetch],
  ])("%s is null, so the plan is made without weather", async (_, fetchImpl) => {
    expect(await createWeather({ fetchImpl })("2026-12-14")).toBeNull();
  });
});
