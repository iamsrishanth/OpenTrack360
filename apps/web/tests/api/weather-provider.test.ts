import assert from "node:assert/strict";
import test from "node:test";
import { createWeatherService, coarseWeatherCoordinate } from "../../src/server/api/weather";
import type { MemberContext, RpcEnvelope } from "../../src/server/api/types";

const member: MemberContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  username: "weather.member",
  sessionId: "22222222-2222-4222-8222-222222222222",
  mustRotatePassword: false,
  sharingEpoch: 1,
};

function openMeteoPayload(): Record<string, unknown> {
  return {
    timezone: "Asia/Kolkata",
    utc_offset_seconds: 19_800,
    current: {
      time: "2026-11-29T14:15",
      temperature_2m: 24.1,
      relative_humidity_2m: 62,
      apparent_temperature: 25.3,
      is_day: 1,
      precipitation: 0,
      rain: 0,
      weather_code: 2,
      wind_speed_10m: 8.2,
      wind_direction_10m: 210,
    },
    hourly: {
      time: ["2026-11-29T15:00", "2026-11-29T16:00", "2026-11-29T17:00", "2026-11-29T18:00", "2026-11-29T19:00", "2026-11-29T20:00"],
      temperature_2m: [24, 23, 22, 21, 20, 19],
      precipitation_probability: [0, 0, 5, 5, 10, 10],
      weather_code: [2, 2, 3, 3, 3, 3],
    },
    daily: {
      time: ["2026-11-29"],
      weather_code: [2],
      temperature_2m_min: [18],
      temperature_2m_max: [28],
      sunrise: ["2026-11-29T06:20"],
      sunset: ["2026-11-29T17:48"],
      uv_index_max: [7.1],
    },
  };
}

test("weather provider snaps coordinates, caches a shared coarse-cell forecast, and removes location from the response", async () => {
  const requestUrls: URL[] = [];
  let requestInit: RequestInit | undefined;
  const service = createWeatherService(async () => ({ httpStatus: 200, body: { allowed: true } }), async (input, init) => {
    requestUrls.push(new URL(String(input)));
    requestInit = init;
    return new Response(JSON.stringify(openMeteoPayload()), { status: 200, headers: { "content-type": "application/json" } });
  });

  const result = await service(member, { circleId: "33333333-3333-4333-8333-333333333333", latitude: 12.9716, longitude: 77.5946 });
  assert.equal(result.httpStatus, 200);
  const requestUrl = requestUrls[0];
  assert.ok(requestUrl);
  assert.equal(requestUrl.origin, "https://api.open-meteo.com");
  assert.equal(requestUrl.searchParams.get("latitude"), "12.95");
  assert.equal(requestUrl.searchParams.get("longitude"), "77.60");
  assert.equal(requestInit?.cache, "force-cache");
  assert.equal((requestInit as RequestInit & { next?: { revalidate?: number } })?.next?.revalidate, 900);
  const body = result.body as Record<string, any>;
  assert.equal(body.provider, "Open-Meteo");
  assert.match(body.attribution, /CC BY 4\.0/);
  assert.equal(body.providerTimeZone, "Asia/Kolkata");
  assert.equal(body.current.temperatureC, 24.1);
  assert.equal(body.current.isDay, true);
  assert.equal(body.nextHours.length, 6);
  assert.equal(body.today.sunriseLocal, "2026-11-29T06:20");
  assert.equal("latitude" in body, false);
  assert.equal("longitude" in body, false);
  assert.equal(coarseWeatherCoordinate(12.9716), 12.95);
});

test("weather admission rejects a caller before making an upstream request", async () => {
  let calls = 0;
  const denied: RpcEnvelope = { httpStatus: 429, body: { error: { code: "rate_limited", message: "Try again later" } } };
  const service = createWeatherService(async () => denied, async () => {
    calls++;
    return new Response("{}", { status: 200 });
  });
  const result = await service(member, { circleId: "33333333-3333-4333-8333-333333333333", latitude: 12.9, longitude: 77.6 });
  assert.deepEqual(result, denied);
  assert.equal(calls, 0);
});

test("weather remains available when polar-day sunrise or sunset values are null", async () => {
  const payload = openMeteoPayload();
  const daily = payload.daily as Record<string, unknown>;
  daily.sunrise = [null];
  daily.sunset = [null];
  const service = createWeatherService(async () => ({ httpStatus: 200, body: { allowed: true } }), async () => new Response(JSON.stringify(payload), { status: 200 }));
  const result = await service(member, { circleId: "33333333-3333-4333-8333-333333333333", latitude: 12.9, longitude: 77.6 });
  assert.equal(result.httpStatus, 200);
  assert.equal((result.body as Record<string, any>).today.sunriseLocal, null);
  assert.equal((result.body as Record<string, any>).today.sunsetLocal, null);
});

test("weather provider errors and malformed payloads return a generic response without provider content", async () => {
  const failure = createWeatherService(async () => ({ httpStatus: 200, body: { allowed: true } }), async () => new Response("provider diagnostic with private URL", { status: 429 }));
  const malformed = createWeatherService(async () => ({ httpStatus: 200, body: { allowed: true } }), async () => new Response(JSON.stringify({ error: true, reason: "provider diagnostic" }), { status: 200 }));
  const input = { circleId: "33333333-3333-4333-8333-333333333333", latitude: 12.9, longitude: 77.6 };
  const failedResult = await failure(member, input);
  const malformedResult = await malformed(member, input);
  assert.equal(failedResult.httpStatus, 503);
  assert.equal(malformedResult.httpStatus, 503);
  assert.deepEqual(failedResult.body, { error: { code: "SERVICE_UNAVAILABLE", message: "Weather is temporarily unavailable" } });
  assert.equal(JSON.stringify(malformedResult.body).includes("provider diagnostic"), false);
});
