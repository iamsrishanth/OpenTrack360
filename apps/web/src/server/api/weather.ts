import type { ApiServices, JsonRecord, MemberContext, RpcEnvelope } from "./types";

const OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast";
const WEATHER_CACHE_SECONDS = 900;
const UPSTREAM_TIMEOUT_MS = 8_000;
const MAX_UPSTREAM_BYTES = 32 * 1024;
const OPEN_METEO_ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)";

type WeatherInput = {
  circleId: string;
  latitude: number;
  longitude: number;
};

type WeatherAdmission = (member: MemberContext, circleId: string) => Promise<RpcEnvelope>;
type WeatherFetcher = typeof fetch;

function genericFailure(): RpcEnvelope {
  return { httpStatus: 503, body: { error: { code: "SERVICE_UNAVAILABLE", message: "Weather is temporarily unavailable" } } };
}

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function numberOrNull(value: unknown, minimum: number, maximum: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum ? value : null;
}

function timeValue(value: unknown): string | null {
  if (typeof value !== "string" || value.length < 10 || value.length > 40) return null;
  return value;
}

function weatherCode(value: unknown): number | null {
  const code = numberOrNull(value, 0, 99);
  return code !== null && Number.isInteger(code) ? code : null;
}

/** Snap to a 0.05 degree grid before sending coordinates to the weather provider. */
export function coarseWeatherCoordinate(value: number): number {
  return Math.round(value * 20) / 20;
}

function normalizeWeatherPayload(payload: unknown, serverTime: string): JsonRecord | null {
  if (!isRecord(payload) || !isRecord(payload.current) || !isRecord(payload.hourly) || !isRecord(payload.daily)) return null;

  const timezone = typeof payload.timezone === "string" && payload.timezone.length <= 64 ? payload.timezone : null;
  const utcOffsetSeconds = numberOrNull(payload.utc_offset_seconds, -50_400, 50_400);
  const current = payload.current;
  const observedAtLocal = timeValue(current.time);
  if (!timezone || utcOffsetSeconds === null || !observedAtLocal) return null;

  const hourlyTimes = payload.hourly.time;
  const hourlyTemperatures = payload.hourly.temperature_2m;
  const hourlyPrecipitation = payload.hourly.precipitation_probability;
  const hourlyCodes = payload.hourly.weather_code;
  if (!Array.isArray(hourlyTimes) || !Array.isArray(hourlyTemperatures) || !Array.isArray(hourlyPrecipitation) || !Array.isArray(hourlyCodes) ||
      hourlyTimes.length < 1 || hourlyTimes.length > 6 || hourlyTemperatures.length !== hourlyTimes.length ||
      hourlyPrecipitation.length !== hourlyTimes.length || hourlyCodes.length !== hourlyTimes.length) return null;

  const daily = payload.daily;
  const dailyTimes = daily.time;
  const dailyMinimum = daily.temperature_2m_min;
  const dailyMaximum = daily.temperature_2m_max;
  const dailySunrise = daily.sunrise;
  const dailySunset = daily.sunset;
  const dailyUv = daily.uv_index_max;
  const dailyCodes = daily.weather_code;
  if (!Array.isArray(dailyTimes) || dailyTimes.length !== 1 || !Array.isArray(dailyMinimum) || !Array.isArray(dailyMaximum) ||
      !Array.isArray(dailySunrise) || !Array.isArray(dailySunset) || !Array.isArray(dailyUv) || !Array.isArray(dailyCodes) ||
      dailyMinimum.length !== 1 || dailyMaximum.length !== 1 || dailySunrise.length !== 1 || dailySunset.length !== 1 ||
      dailyUv.length !== 1 || dailyCodes.length !== 1) return null;

  const dateLocal = timeValue(dailyTimes[0]);
  const sunriseLocal = dailySunrise[0] === null ? null : timeValue(dailySunrise[0]);
  const sunsetLocal = dailySunset[0] === null ? null : timeValue(dailySunset[0]);
  if (!dateLocal || dateLocal.length !== 10 || (dailySunrise[0] !== null && !sunriseLocal) || (dailySunset[0] !== null && !sunsetLocal)) return null;

  const isDayNumber = numberOrNull(current.is_day, 0, 1);
  const nextHours = hourlyTimes.map((time, index) => ({
    timeLocal: timeValue(time),
    temperatureC: numberOrNull(hourlyTemperatures[index], -100, 80),
    precipitationProbabilityPercent: numberOrNull(hourlyPrecipitation[index], 0, 100),
    weatherCode: weatherCode(hourlyCodes[index]),
  }));
  if (nextHours.some((hour) => hour.timeLocal === null)) return null;

  return {
    provider: "Open-Meteo",
    attribution: OPEN_METEO_ATTRIBUTION,
    serverTime,
    providerTimeZone: timezone,
    utcOffsetSeconds,
    current: {
      observedAtLocal,
      temperatureC: numberOrNull(current.temperature_2m, -100, 80),
      apparentTemperatureC: numberOrNull(current.apparent_temperature, -100, 100),
      relativeHumidityPercent: numberOrNull(current.relative_humidity_2m, 0, 100),
      isDay: isDayNumber === null ? null : isDayNumber === 1,
      precipitationMm: numberOrNull(current.precipitation, 0, 10_000),
      rainMm: numberOrNull(current.rain, 0, 10_000),
      weatherCode: weatherCode(current.weather_code),
      windSpeedKmh: numberOrNull(current.wind_speed_10m, 0, 500),
      windDirectionDegrees: numberOrNull(current.wind_direction_10m, 0, 360),
    },
    nextHours,
    today: {
      dateLocal,
      weatherCode: weatherCode(dailyCodes[0]),
      minimumTemperatureC: numberOrNull(dailyMinimum[0], -100, 80),
      maximumTemperatureC: numberOrNull(dailyMaximum[0], -100, 80),
      sunriseLocal,
      sunsetLocal,
      uvIndexMax: numberOrNull(dailyUv[0], 0, 50),
    },
  };
}

export function createWeatherService(admit: WeatherAdmission, fetcher: WeatherFetcher = fetch): ApiServices["getWeatherForecast"] {
  return async (member, input) => {
    const circleId = typeof input.circleId === "string" ? input.circleId : "";
    const allowed = await admit(member, circleId).catch(() => null);
    if (!allowed || !Number.isInteger(allowed.httpStatus) || !isRecord(allowed.body)) return genericFailure();
    if (allowed.httpStatus !== 200) {
      if ([401, 403, 428, 429].includes(allowed.httpStatus)) return allowed;
      return genericFailure();
    }
    if (allowed.body.allowed !== true) return genericFailure();

    try {
      const latitude = coarseWeatherCoordinate(input.latitude as number);
      const longitude = coarseWeatherCoordinate(input.longitude as number);
      const url = new URL(OPEN_METEO_ENDPOINT);
      url.searchParams.set("latitude", latitude.toFixed(2));
      url.searchParams.set("longitude", longitude.toFixed(2));
      url.searchParams.set("current", "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m");
      url.searchParams.set("hourly", "temperature_2m,precipitation_probability,weather_code");
      url.searchParams.set("daily", "weather_code,temperature_2m_min,temperature_2m_max,sunrise,sunset,uv_index_max");
      url.searchParams.set("forecast_days", "1");
      url.searchParams.set("forecast_hours", "6");
      url.searchParams.set("timezone", "auto");
      url.searchParams.set("timeformat", "iso8601");
      url.searchParams.set("temperature_unit", "celsius");
      url.searchParams.set("wind_speed_unit", "kmh");
      url.searchParams.set("precipitation_unit", "mm");

      const response = await fetcher(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "force-cache",
        next: { revalidate: WEATHER_CACHE_SECONDS },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      const contentLength = Number(response.headers.get("content-length") || 0);
      if (contentLength > MAX_UPSTREAM_BYTES) return genericFailure();
      const text = await response.text();
      if (new TextEncoder().encode(text).byteLength > MAX_UPSTREAM_BYTES || !response.ok) return genericFailure();
      const payload: unknown = JSON.parse(text);
      const body = normalizeWeatherPayload(payload, new Date().toISOString());
      if (!body) return genericFailure();
      return { httpStatus: 200, body };
    } catch {
      return genericFailure();
    }
  };
}
