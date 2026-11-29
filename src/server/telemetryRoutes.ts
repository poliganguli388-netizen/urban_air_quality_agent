import { Router, type Request, type Response } from 'express';
import type { AirQualitySnapshot, HourlyPoint } from '../types/airQuality.ts';
import { clampString, validateCoordinates } from '../utils/validation.ts';
import { classifyUsAqi, determineDominantPollutant } from './aqiDomain.ts';
import { sendApiError, TtlCache } from './cacheAndRateLimit.ts';

interface OpenMeteoAirQualityPayload {
  timezone?: string;
  current?: Record<string, number | string | null>;
  hourly?: {
    time?: string[];
    us_aqi?: Array<number | null>;
    pm2_5?: Array<number | null>;
    ozone?: Array<number | null>;
    nitrogen_dioxide?: Array<number | null>;
  };
}

export function toNumberOrNull(val: unknown): number | null {
  return typeof val === 'number' && !Number.isNaN(val) ? val : null;
}

export function buildAirQualitySnapshot(params: {
  lat: number;
  lon: number;
  cityName: string;
  region?: string;
  country?: string;
  aqData: OpenMeteoAirQualityPayload;
  weatherCurrent: Record<string, number | null>;
}): AirQualitySnapshot {
  const { lat, lon, cityName, region, country, aqData, weatherCurrent } = params;
  const current = aqData.current ?? {};

  const pollutants = {
    pm2_5: toNumberOrNull(current.pm2_5),
    pm10: toNumberOrNull(current.pm10),
    ozone: toNumberOrNull(current.ozone),
    nitrogen_dioxide: toNumberOrNull(current.nitrogen_dioxide),
    carbon_monoxide: toNumberOrNull(current.carbon_monoxide),
    sulphur_dioxide: toNumberOrNull(current.sulphur_dioxide),
    dust: toNumberOrNull(current.dust),
    uv_index: toNumberOrNull(current.uv_index),
  };

  const usAqi = toNumberOrNull(current.us_aqi);
  const europeanAqi = toNumberOrNull(current.european_aqi);

  const hourlyTimes = aqData.hourly?.time ?? [];
  const currentTimeStr = typeof current.time === 'string' ? current.time.slice(0, 13) : '';
  let startIndex = currentTimeStr
    ? hourlyTimes.findIndex((t) => t.startsWith(currentTimeStr))
    : -1;
  if (startIndex < 0) startIndex = 0;

  const mapHourlyAt = (i: number): HourlyPoint => ({
    time: hourlyTimes[i],
    usAqi: toNumberOrNull(aqData.hourly?.us_aqi?.[i]),
    pm2_5: toNumberOrNull(aqData.hourly?.pm2_5?.[i]),
    ozone: toNumberOrNull(aqData.hourly?.ozone?.[i]),
    nitrogen_dioxide: toNumberOrNull(aqData.hourly?.nitrogen_dioxide?.[i]),
  });

  const previousStart = Math.max(0, startIndex - 6);
  const previousHourly = hourlyTimes
    .slice(previousStart, startIndex)
    .map((_, idx) => mapHourlyAt(previousStart + idx));

  const hourly = hourlyTimes
    .slice(startIndex, startIndex + 24)
    .map((_, idx) => mapHourlyAt(startIndex + idx));

  return {
    source: 'open-meteo-live',
    location: {
      name: cityName,
      region,
      country,
      latitude: lat,
      longitude: lon,
      timezone: aqData.timezone ?? 'UTC',
    },
    observedAt: typeof current.time === 'string' ? current.time : new Date().toISOString(),
    usAqi,
    europeanAqi,
    category: classifyUsAqi(usAqi),
    dominantPollutant: determineDominantPollutant(pollutants),
    pollutants,
    weather: {
      temperature: toNumberOrNull(weatherCurrent.temperature_2m),
      humidity: toNumberOrNull(weatherCurrent.relative_humidity_2m),
      windSpeed: toNumberOrNull(weatherCurrent.wind_speed_10m),
      windDirection: toNumberOrNull(weatherCurrent.wind_direction_10m),
    },
    hourly,
    previousHourly,
  };
}

export function createTelemetryRouter(): Router {
  const router = Router();
  const geocodeCache = new TtlCache<Array<Record<string, unknown>>>(200);
  const reverseGeocodeCache = new TtlCache<Record<string, unknown>>(200);
  const airQualityCache = new TtlCache<AirQualitySnapshot>(200);

  router.get('/api/geocode', async (req: Request, res: Response) => {
    try {
      const q = clampString(req.query.q, 100);
      if (q.length < 2) {
        res.json({ results: [] });
        return;
      }
      const cacheKey = q.toLowerCase();
      const cached = geocodeCache.get(cacheKey);
      if (cached) {
        res.json({ results: cached });
        return;
      }

      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
      const upstream = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!upstream.ok) {
        res.status(502).json({ error: `Geocoding upstream error (${upstream.status})` });
        return;
      }

      const data = (await upstream.json()) as { results?: Array<Record<string, unknown>> };
      const results = (data.results ?? []).map((item) => ({
        id: Number(item.id),
        name: String(item.name ?? ''),
        latitude: Number(item.latitude),
        longitude: Number(item.longitude),
        country: String(item.country ?? ''),
        admin1: item.admin1 ? String(item.admin1) : undefined,
        timezone: item.timezone ? String(item.timezone) : undefined,
      }));
      geocodeCache.set(cacheKey, results, 10 * 60_000);
      res.json({ results });
    } catch (err) {
      sendApiError(res, err, 'Geocoding failed');
    }
  });

  router.get('/api/reverse-geocode', async (req: Request, res: Response) => {
    const coords = validateCoordinates(req.query.lat, req.query.lon);
    if (!coords) {
      res.status(400).json({ error: 'Valid lat (-90..90) and lon (-180..180) are required.' });
      return;
    }
    const { lat, lon } = coords;
    const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    const cached = reverseGeocodeCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`;
      const upstream = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (upstream.ok) {
        const data = (await upstream.json()) as Record<string, unknown>;
        const name = clampString(
          data.city || data.locality || data.principalSubdivision || 'Current Location',
          120
        );
        const region = data.principalSubdivision ? clampString(data.principalSubdivision, 120) : undefined;
        const country = data.countryName ? clampString(data.countryName, 80) : undefined;
        const payload = { name, region, country, latitude: lat, longitude: lon };
        reverseGeocodeCache.set(cacheKey, payload, 30 * 60_000);
        res.json(payload);
        return;
      }
    } catch {
      // Fall back to formatted coordinates below when reverse-geocoding upstream is unreachable
    }

    const fallback = {
      name: `Station (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
      latitude: lat,
      longitude: lon,
    };
    reverseGeocodeCache.set(cacheKey, fallback, 5 * 60_000);
    res.json(fallback);
  });

  router.get('/api/air-quality', async (req: Request, res: Response) => {
    try {
      const coords = validateCoordinates(req.query.lat, req.query.lon);
      if (!coords) {
        res.status(400).json({ error: 'Valid latitude (-90..90) and longitude (-180..180) are required.' });
        return;
      }
      const { lat, lon } = coords;

      const cityName =
        clampString(req.query.name, 120) || `Coordinates ${lat.toFixed(2)}, ${lon.toFixed(2)}`;
      const region = clampString(req.query.region, 120) || undefined;
      const country = clampString(req.query.country, 80) || undefined;

      const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
      const cached = airQualityCache.get(cacheKey);
      if (cached) {
        res.json({
          ...cached,
          location: {
            ...cached.location,
            name: cityName,
            region,
            country,
          },
        });
        return;
      }

      const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,dust,uv_index&hourly=us_aqi,pm10,pm2_5,ozone,nitrogen_dioxide&timezone=auto&past_days=1&forecast_days=2`;
      const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m&timezone=auto`;

      const [aqResp, weatherResp] = await Promise.all([
        fetch(aqUrl, { signal: AbortSignal.timeout(10_000) }),
        fetch(weatherUrl, { signal: AbortSignal.timeout(10_000) }),
      ]);

      if (!aqResp.ok) {
        res.status(502).json({ error: `Open-Meteo Air Quality API returned ${aqResp.status}` });
        return;
      }

      const aqData = (await aqResp.json()) as OpenMeteoAirQualityPayload;
      let weatherCurrent: Record<string, number | null> = {};
      if (weatherResp.ok) {
        const weatherJson = (await weatherResp.json()) as { current?: Record<string, number | null> };
        weatherCurrent = weatherJson.current ?? {};
      }

      const snapshot = buildAirQualitySnapshot({
        lat,
        lon,
        cityName,
        region,
        country,
        aqData,
        weatherCurrent,
      });

      airQualityCache.set(cacheKey, snapshot, 3 * 60_000);
      res.json(snapshot);
    } catch (err) {
      sendApiError(res, err, 'Failed to fetch air quality telemetry');
    }
  });

  return router;
}
