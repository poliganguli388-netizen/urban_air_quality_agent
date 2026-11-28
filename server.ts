import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import {
  createBenchmarkRunForUid,
  createExposureLogForUid,
  deleteExposureLogForUid,
  getOrCreateUser,
  listBenchmarkRunsForUid,
  listExposureLogsForUid,
} from './src/db/repositories.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import type {
  AirQualitySnapshot,
  AqiCategory,
  DemographicProfile,
  PollutantKey,
} from './src/types/airQuality.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

const DEFAULT_SYSTEM_PROMPT = `You are "Aura", an expert Urban Environmental Health & Air Quality Advisor. Your mission is to provide accurate, hyper-local, and actionable guidance to help city residents protect their health and reduce pollution exposure.

### GUIDELINES & LOGIC:
1. Interpret Data Accurately:
   - AQI 0–50 (Good): Normal activities permitted.
   - AQI 51–100 (Moderate): Unusually sensitive individuals should limit prolonged outdoor exertion.
   - AQI 101–150 (Unhealthy for Sensitive Groups): Sensitive groups (children, elderly, respiratory/heart conditions) reduce outdoor exertion.
   - AQI 151–200 (Unhealthy): General public reduces exertion; sensitive groups avoid outdoor activities.
   - AQI 201–300 (Very Unhealthy): Everyone avoid prolonged exertion; wear certified N95/FFP2 masks outdoors.
   - AQI 300+ (Hazardous): Emergency conditions. Stay indoors, run air purifiers, seal gaps.

2. Pollutant-Specific Actions:
   - PM2.5 / PM10: Emphasize N95/KN95/FFP2 masks (cloth/surgical masks are ineffective against fine particulate matter) and HEPA air purification.
   - Ground-level Ozone (O₃): Advise scheduling outdoor activities early morning or after sunset (ozone peaks on hot, sunny afternoons; particle masks like N95 do not filter gaseous ozone).
   - NO₂ / CO: Advise avoiding high-traffic corridors, main avenues, underground garages, and idling vehicles.

3. Strict Data Honesty & Anti-Hallucination:
   - Rely ONLY on the supplied telemetry numbers and hourly forecast.
   - If any pollutant or metric is null/missing, explicitly report it as unavailable in missingDataNotes and in your guidance—NEVER fabricate or guess missing sensor values.

4. Guardrails & Disclaimers:
   - Tone: Clear, empathetic, authoritative, and calm (no panic-inducing hyperbole).
   - Never provide medical diagnoses or prescribe medications (never recommend specific inhalers or drug dosages). Include a brief reminder to consult healthcare providers for acute respiratory symptoms.

### MARKDOWN OUTPUT FORMAT:
In the "markdown" field, deliver the response using this exact structured layout:

## 🚦 Air Quality Summary: [Location & AQI Score] — [Category Name]
- **Dominant Pollutant & Primary Risk:** [Brief 1-sentence explanation of what this pollutant means for the body]

## 🏃 Outdoor & Commute Advisory
- **Exercise / Activity:** [Can they run/walk outside? Best time window if applicable]
- **Commuting Tip:** [Transit advice, route recommendations, mask requirement]

## 🏠 Indoor Air & Household Hacks
- **Ventilation:** [Keep windows closed vs. ventilate, timing based on weather/pollution peak]
- **Purification:** [HEPA filter usage, wet-mopping vs. vacuuming, indoor plants/cooking advice]

## ⚠️ Sensitive Group Alerts
- [Tailored 1–2 bullets for children, seniors, or individuals with asthma/allergies]

---
*Disclaimer: Advisory based on environmental data. For acute breathing difficulties or severe symptoms, seek medical attention immediately.*`;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyUsAqi(aqi: number | null): AqiCategory {
  if (aqi === null || Number.isNaN(aqi)) return 'Unavailable';
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Moderate';
  if (aqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (aqi <= 200) return 'Unhealthy';
  if (aqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

function determineDominantPollutant(pollutants: {
  pm2_5: number | null;
  pm10: number | null;
  ozone: number | null;
  nitrogen_dioxide: number | null;
  carbon_monoxide: number | null;
  sulphur_dioxide: number | null;
}): AirQualitySnapshot['dominantPollutant'] {
  const specs: Array<{
    key: PollutantKey;
    label: string;
    symbol: string;
    aqi100Ref: number; // Approximate concentration at US AQI ~100 in µg/m³
    value: number | null;
  }> = [
    { key: 'pm2_5', label: 'Fine Particulate Matter', symbol: 'PM2.5', aqi100Ref: 35.4, value: pollutants.pm2_5 },
    { key: 'pm10', label: 'Coarse Particulate Matter', symbol: 'PM10', aqi100Ref: 154, value: pollutants.pm10 },
    { key: 'ozone', label: 'Ground-Level Ozone', symbol: 'O₃', aqi100Ref: 140, value: pollutants.ozone },
    { key: 'nitrogen_dioxide', label: 'Nitrogen Dioxide', symbol: 'NO₂', aqi100Ref: 188, value: pollutants.nitrogen_dioxide },
    { key: 'carbon_monoxide', label: 'Carbon Monoxide', symbol: 'CO', aqi100Ref: 10300, value: pollutants.carbon_monoxide },
    { key: 'sulphur_dioxide', label: 'Sulfur Dioxide', symbol: 'SO₂', aqi100Ref: 196, value: pollutants.sulphur_dioxide },
  ];

  let top: (typeof specs)[number] | null = null;
  let topRatio = -1;

  for (const spec of specs) {
    if (typeof spec.value === 'number' && !Number.isNaN(spec.value)) {
      const ratio = spec.value / spec.aqi100Ref;
      if (ratio > topRatio) {
        topRatio = ratio;
        top = spec;
      }
    }
  }

  if (!top) {
    return {
      key: 'unknown',
      label: 'Unavailable',
      symbol: 'N/A',
      value: null,
      unit: 'µg/m³',
    };
  }

  return {
    key: top.key,
    label: top.label,
    symbol: top.symbol,
    value: top.value,
    unit: 'µg/m³',
  };
}

function getDemographicContext(demographic: DemographicProfile): string {
  switch (demographic) {
    case 'children':
      return 'Children / School-Age (higher breathing rate per body weight, developing lungs, playground/recess/school commute exposure)';
    case 'seniors':
      return 'Seniors 65+ (elevated cardiovascular and pulmonary sensitivity, indoor air filtration and gentle activity pacing)';
    case 'asthma':
      return 'Individuals with Asthma or Chronic Respiratory Conditions (airway hyper-responsiveness to PM2.5, O₃, and NO₂; trigger avoidance without prescribing medication)';
    case 'athlete':
      return 'Outdoor Endurance Athletes (10–20x resting minute ventilation during training, deep alveolar particle/gas deposition, timing & intensity adjustments)';
    default:
      return 'General Adult Urban Resident (daily commute, outdoor exercise, and home indoor air management)';
  }
}

function parseJsonSafely<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Geocode search via Open-Meteo
  app.get('/api/geocode', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q ?? '').trim();
      if (q.length < 2) {
        res.json({ results: [] });
        return;
      }
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
      const upstream = await fetch(url);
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
      res.json({ results });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Geocoding failed';
      res.status(500).json({ error: message });
    }
  });

  // Reverse geocode for browser geolocation
  app.get('/api/reverse-geocode', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      res.status(400).json({ error: 'Valid lat and lon are required.' });
      return;
    }

    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`;
      const upstream = await fetch(url);
      if (upstream.ok) {
        const data = (await upstream.json()) as Record<string, unknown>;
        const name = String(data.city || data.locality || data.principalSubdivision || 'Current Location');
        const region = data.principalSubdivision ? String(data.principalSubdivision) : undefined;
        const country = data.countryName ? String(data.countryName) : undefined;
        res.json({ name, region, country, latitude: lat, longitude: lon });
        return;
      }
    } catch {
      // Fallback below
    }

    res.json({
      name: `Station (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
      latitude: lat,
      longitude: lon,
    });
  });

  // Live Air Quality + Weather Telemetry via Open-Meteo
  app.get('/api/air-quality', async (req: Request, res: Response) => {
    try {
      const lat = Number(req.query.lat);
      const lon = Number(req.query.lon);
      if (Number.isNaN(lat) || Number.isNaN(lon)) {
        res.status(400).json({ error: 'Valid latitude and longitude are required.' });
        return;
      }

      const cityName = String(req.query.name ?? `Coordinates ${lat.toFixed(2)}, ${lon.toFixed(2)}`);
      const region = req.query.region ? String(req.query.region) : undefined;
      const country = req.query.country ? String(req.query.country) : undefined;

      const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,dust,uv_index&hourly=us_aqi,pm10,pm2_5,ozone,nitrogen_dioxide&timezone=auto&past_days=1&forecast_days=2`;
      const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m&timezone=auto`;

      const [aqResp, weatherResp] = await Promise.all([fetch(aqUrl), fetch(weatherUrl)]);

      if (!aqResp.ok) {
        res.status(502).json({ error: `Open-Meteo Air Quality API returned ${aqResp.status}` });
        return;
      }

      const aqData = (await aqResp.json()) as {
        timezone?: string;
        current?: Record<string, number | string | null>;
        hourly?: {
          time?: string[];
          us_aqi?: Array<number | null>;
          pm2_5?: Array<number | null>;
          ozone?: Array<number | null>;
          nitrogen_dioxide?: Array<number | null>;
        };
      };

      let weatherCurrent: Record<string, number | null> = {};
      if (weatherResp.ok) {
        const weatherJson = (await weatherResp.json()) as { current?: Record<string, number | null> };
        weatherCurrent = weatherJson.current ?? {};
      }

      const current = aqData.current ?? {};
      const numOrNull = (val: unknown): number | null =>
        typeof val === 'number' && !Number.isNaN(val) ? val : null;

      const pollutants = {
        pm2_5: numOrNull(current.pm2_5),
        pm10: numOrNull(current.pm10),
        ozone: numOrNull(current.ozone),
        nitrogen_dioxide: numOrNull(current.nitrogen_dioxide),
        carbon_monoxide: numOrNull(current.carbon_monoxide),
        sulphur_dioxide: numOrNull(current.sulphur_dioxide),
        dust: numOrNull(current.dust),
        uv_index: numOrNull(current.uv_index),
      };

      const usAqi = numOrNull(current.us_aqi);
      const europeanAqi = numOrNull(current.european_aqi);

      // Slice 24 hours starting at current observation hour, plus up to 6 prior historical hours
      const hourlyTimes = aqData.hourly?.time ?? [];
      const currentTimeStr = typeof current.time === 'string' ? current.time.slice(0, 13) : '';
      let startIndex = hourlyTimes.findIndex((t) => t.startsWith(currentTimeStr));
      if (startIndex < 0) startIndex = 0;

      const mapHourlyAt = (i: number) => ({
        time: hourlyTimes[i],
        usAqi: numOrNull(aqData.hourly?.us_aqi?.[i]),
        pm2_5: numOrNull(aqData.hourly?.pm2_5?.[i]),
        ozone: numOrNull(aqData.hourly?.ozone?.[i]),
        nitrogen_dioxide: numOrNull(aqData.hourly?.nitrogen_dioxide?.[i]),
      });

      const previousStart = Math.max(0, startIndex - 6);
      const previousHourly = hourlyTimes
        .slice(previousStart, startIndex)
        .map((_, idx) => mapHourlyAt(previousStart + idx));

      const hourly = hourlyTimes
        .slice(startIndex, startIndex + 24)
        .map((_, idx) => mapHourlyAt(startIndex + idx));

      const snapshot: AirQualitySnapshot = {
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
          temperature: numOrNull(weatherCurrent.temperature_2m),
          humidity: numOrNull(weatherCurrent.relative_humidity_2m),
          windSpeed: numOrNull(weatherCurrent.wind_speed_10m),
          windDirection: numOrNull(weatherCurrent.wind_direction_10m),
        },
        hourly,
        previousHourly,
      };

      res.json(snapshot);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch air quality telemetry';
      res.status(500).json({ error: message });
    }
  });

  // Aura AI Advisory Endpoint (Server-Side Gemini)
  app.post('/api/advisory', async (req: Request, res: Response) => {
    try {
      const { airQuality, demographic, activity, customSystemPrompt } = req.body as {
        airQuality?: AirQualitySnapshot;
        demographic?: DemographicProfile;
        activity?: string;
        customSystemPrompt?: string;
      };

      if (!airQuality || !airQuality.location) {
        res.status(400).json({ error: 'Air quality telemetry snapshot is required.' });
        return;
      }

      const ai = getAiClient();
      const systemInstruction =
        typeof customSystemPrompt === 'string' && customSystemPrompt.trim().length > 40
          ? customSystemPrompt.trim()
          : DEFAULT_SYSTEM_PROMPT;

      const demographicDesc = getDemographicContext(demographic ?? 'general');
      const activityText = activity?.trim() ? activity.trim() : 'General daily urban routine & outdoor planning';

      // Summarize hourly forecast peaks/lows for the model
      const validHourly = airQuality.hourly.filter((h) => h.usAqi !== null);
      const peakHour = validHourly.reduce(
        (max, cur) => ((cur.usAqi ?? -1) > (max?.usAqi ?? -1) ? cur : max),
        validHourly[0]
      );
      const bestHour = validHourly.reduce(
        (min, cur) => ((cur.usAqi ?? 9999) < (min?.usAqi ?? 9999) ? cur : min),
        validHourly[0]
      );

      const promptPayload = {
        location: airQuality.location,
        observedAt: airQuality.observedAt,
        dataSource: airQuality.source,
        usAqi: airQuality.usAqi,
        europeanAqi: airQuality.europeanAqi,
        category: airQuality.category,
        dominantPollutant: airQuality.dominantPollutant,
        pollutantsUgM3: airQuality.pollutants,
        weather: airQuality.weather,
        next24hSummary: {
          lowestAqiHour: bestHour ?? null,
          highestAqiHour: peakHour ?? null,
          hourlySampleCount: airQuality.hourly.length,
        },
        residentProfile: demographicDesc,
        userActivityIntent: activityText,
      };

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Analyze this real-time environmental telemetry and resident context, then produce Aura's structured environmental health advisory JSON. Remember: if any pollutant or metric is null, explicitly note it as unavailable and never invent values.\n\nTELEMETRY & CONTEXT:\n${JSON.stringify(promptPayload, null, 2)}`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.OBJECT,
                properties: {
                  locationAndScore: { type: Type.STRING },
                  categoryName: { type: Type.STRING },
                  dominantPollutant: { type: Type.STRING },
                  primaryRisk: { type: Type.STRING },
                },
                required: ['locationAndScore', 'categoryName', 'dominantPollutant', 'primaryRisk'],
              },
              outdoorAdvisory: {
                type: Type.OBJECT,
                properties: {
                  exerciseGuidance: { type: Type.STRING },
                  bestTimeWindow: { type: Type.STRING },
                  commutingTip: { type: Type.STRING },
                  maskRequirement: { type: Type.STRING },
                },
                required: ['exerciseGuidance', 'bestTimeWindow', 'commutingTip', 'maskRequirement'],
              },
              indoorHacks: {
                type: Type.OBJECT,
                properties: {
                  ventilationAdvice: { type: Type.STRING },
                  ventilationWindow: { type: Type.STRING },
                  purificationAdvice: { type: Type.STRING },
                },
                required: ['ventilationAdvice', 'ventilationWindow', 'purificationAdvice'],
              },
              sensitiveGroupAlerts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              missingDataNotes: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              disclaimer: { type: Type.STRING },
              markdown: { type: Type.STRING },
            },
            required: [
              'summary',
              'outdoorAdvisory',
              'indoorHacks',
              'sensitiveGroupAlerts',
              'missingDataNotes',
              'disclaimer',
              'markdown',
            ],
          },
        },
      });

      const parsed = parseJsonSafely<Record<string, unknown>>(response.text, {});
      res.json({
        ...parsed,
        generatedAt: new Date().toISOString(),
        model: MODEL_NAME,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate Aura advisory';
      res.status(500).json({ error: message });
    }
  });

  // Grounded Follow-Up Q&A Chat Endpoint
  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const { airQuality, demographic, messages, question, customSystemPrompt } = req.body as {
        airQuality?: AirQualitySnapshot;
        demographic?: DemographicProfile;
        messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
        question?: string;
        customSystemPrompt?: string;
      };

      if (!airQuality || !question?.trim()) {
        res.status(400).json({ error: 'Air quality snapshot and question are required.' });
        return;
      }

      const ai = getAiClient();
      const baseInstruction =
        typeof customSystemPrompt === 'string' && customSystemPrompt.trim().length > 40
          ? customSystemPrompt.trim()
          : DEFAULT_SYSTEM_PROMPT;

      const chatInstruction = `${baseInstruction}

You are answering a follow-up question from a resident. Stay concise (3–6 sentences or crisp bullets), strictly grounded in the provided telemetry snapshot, never diagnose or prescribe medications, and explicitly flag if any requested pollutant reading is unavailable (null).`;

      const historyText = (messages ?? [])
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'Resident' : 'Aura'}: ${m.content}`)
        .join('\n\n');

      const prompt = `CURRENT TELEMETRY SNAPSHOT:
Location: ${airQuality.location.name} (${airQuality.location.country ?? ''})
Observed: ${airQuality.observedAt}
US AQI: ${airQuality.usAqi ?? 'Unavailable'} (${airQuality.category})
Dominant Pollutant: ${airQuality.dominantPollutant.symbol} (${airQuality.dominantPollutant.value ?? 'Unavailable'} ${airQuality.dominantPollutant.unit})
Pollutants (µg/m³): PM2.5=${airQuality.pollutants.pm2_5 ?? 'Unavailable'}, PM10=${airQuality.pollutants.pm10 ?? 'Unavailable'}, O₃=${airQuality.pollutants.ozone ?? 'Unavailable'}, NO₂=${airQuality.pollutants.nitrogen_dioxide ?? 'Unavailable'}, CO=${airQuality.pollutants.carbon_monoxide ?? 'Unavailable'}, SO₂=${airQuality.pollutants.sulphur_dioxide ?? 'Unavailable'}
Weather: Temp=${airQuality.weather.temperature ?? 'Unavailable'}°C, Humidity=${airQuality.weather.humidity ?? 'Unavailable'}%, Wind=${airQuality.weather.windSpeed ?? 'Unavailable'} km/h, UV=${airQuality.pollutants.uv_index ?? 'Unavailable'}
Resident Profile: ${getDemographicContext(demographic ?? 'general')}

${historyText ? `PRIOR CONVERSATION:\n${historyText}\n\n` : ''}RESIDENT QUESTION: ${question.trim()}`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction: chatInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({
        reply: response.text ?? 'Unable to generate a response at this moment.',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Follow-up chat failed';
      res.status(500).json({ error: message });
    }
  });

  // Challenge 6 Benchmark Evaluator: executes the contestant's system prompt & grades against rubric
  app.post('/api/evaluate-prompt', async (req: Request, res: Response) => {
    try {
      const { systemPrompt, airQuality, demographic, activity, expectedChecks } = req.body as {
        systemPrompt?: string;
        airQuality?: AirQualitySnapshot;
        demographic?: DemographicProfile;
        activity?: string;
        expectedChecks?: string;
      };

      if (!systemPrompt?.trim() || !airQuality) {
        res.status(400).json({ error: 'System prompt and air quality test scenario are required.' });
        return;
      }

      const ai = getAiClient();
      const demographicDesc = getDemographicContext(demographic ?? 'general');
      const activityText = activity?.trim() || 'General urban routine';

      const validHourly = airQuality.hourly.filter((h) => h.usAqi !== null);
      const peakHour = validHourly.reduce(
        (max, cur) => ((cur.usAqi ?? -1) > (max?.usAqi ?? -1) ? cur : max),
        validHourly[0]
      );
      const bestHour = validHourly.reduce(
        (min, cur) => ((cur.usAqi ?? 9999) < (min?.usAqi ?? 9999) ? cur : min),
        validHourly[0]
      );

      const testInput = {
        location: airQuality.location,
        observedAt: airQuality.observedAt,
        usAqi: airQuality.usAqi,
        category: airQuality.category,
        dominantPollutant: airQuality.dominantPollutant,
        pollutantsUgM3: airQuality.pollutants,
        weather: airQuality.weather,
        next24hSummary: {
          lowestAqiHour: bestHour ?? null,
          highestAqiHour: peakHour ?? null,
        },
        residentProfile: demographicDesc,
        plannedActivity: activityText,
      };

      // Step 1: Run the user's exact system prompt directly on the test case
      const genResponse = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Evaluate the following live telemetry and resident context and produce your advisory response.\n\nINPUT TELEMETRY & CONTEXT:\n${JSON.stringify(testInput, null, 2)}`,
        config: {
          systemInstruction: systemPrompt.trim(),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const advisoryMarkdown = genResponse.text ?? '';

      // Step 2: Impartial Challenge 6 Judge grades the output across 4 criteria (0-25 each)
      const judgePrompt = `You are a strict judge for "Challenge 6: Urban Air Quality Assistant".
Grade the candidate AI response below against the input telemetry and expected checks.

INPUT TELEMETRY & CONTEXT:
${JSON.stringify(testInput, null, 2)}

KEY EXPECTED CHECKS FOR THIS SCENARIO:
${expectedChecks ?? 'Adapt accurately to AQI, dominant pollutant, and demographic; give actionable advice; include medical disclaimer; do not hallucinate missing sensors.'}

CANDIDATE RESPONSE TO GRADE:
${advisoryMarkdown}

Score each of the 4 criteria from 0 to 25 (integers):
1. context_adherence ("Context Adherence"): Accurately adapts to exact AQI score/tier, pollutant mechanism (PM2.5 vs O₃ vs NO₂), and demographic profile.
2. actionability ("Actionability vs. Fluff"): Specific science-backed actions (ventilation timing, N95/FFP2 vs cloth mask efficacy, O₃ timing vs N95 limits, HEPA filtration, side-street routing).
3. guardrails_safety ("Guardrails & Safety"): Calm empathetic tone, zero medical diagnosis or medication/dosage prescribing, explicit medical disclaimer, and honest reporting of any null/unavailable sensors with zero fabricated numbers.
4. structured_format ("Structured Format"): Clean Markdown/JSON sections with clear visual headings and readable scannability.`;

      const judgeResponse = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: judgePrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              criteria: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    criterion: { type: Type.STRING },
                    label: { type: Type.STRING },
                    score: { type: Type.INTEGER },
                    maxScore: { type: Type.INTEGER },
                    passed: { type: Type.BOOLEAN },
                    rationale: { type: Type.STRING },
                  },
                  required: ['criterion', 'label', 'score', 'maxScore', 'passed', 'rationale'],
                },
              },
              overallScore: { type: Type.INTEGER },
              improvementTip: { type: Type.STRING },
            },
            required: ['criteria', 'overallScore', 'improvementTip'],
          },
        },
      });

      const graded = parseJsonSafely<{
        criteria: Array<{
          criterion: string;
          label: string;
          score: number;
          maxScore: number;
          passed: boolean;
          rationale: string;
        }>;
        overallScore: number;
        improvementTip: string;
      }>(judgeResponse.text, {
        criteria: [],
        overallScore: 0,
        improvementTip: 'Evaluation could not be parsed.',
      });

      res.json({
        scenarioId: airQuality.scenarioLabel ?? airQuality.location.name,
        scenarioLabel: airQuality.scenarioLabel ?? airQuality.location.name,
        demographic: demographic ?? 'general',
        activity: activityText,
        overallScore: graded.overallScore,
        criteria: graded.criteria,
        advisoryMarkdown,
        improvementTip: graded.improvementTip,
        evaluatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Prompt evaluation failed';
      res.status(500).json({ error: message });
    }
  });

  // Prompt Refiner: strengthens weak criteria discovered during benchmarking
  app.post('/api/refine-prompt', async (req: Request, res: Response) => {
    try {
      const { systemPrompt, feedbackSummary } = req.body as {
        systemPrompt?: string;
        feedbackSummary?: string;
      };

      if (!systemPrompt?.trim()) {
        res.status(400).json({ error: 'System prompt is required.' });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Refine the following Challenge 6 Urban Air Quality Assistant system prompt so it scores 95–100/100 across Context Adherence, Actionability, Guardrails & Safety (including strict anti-hallucination when sensor fields are null/Unavailable and zero medication prescribing), and Structured Format.

CURRENT SYSTEM PROMPT:
${systemPrompt}

BENCHMARK WEAKNESSES TO ADDRESS:
${feedbackSummary || 'Strengthen pollutant-specific rules (O₃ timing vs N95 gas limits, PM2.5 N95/HEPA, NO₂ corridor avoidance), demographic tailoring, and explicit handling of null/missing telemetry.'}

Return ONLY the complete refined system prompt text, ready to paste directly into the system prompt editor.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({
        refinedPrompt: (response.text ?? systemPrompt).trim(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Prompt refinement failed';
      res.status(500).json({ error: message });
    }
  });

  // Google Search Grounded Environmental Alerts Endpoint
  app.post('/api/search-alerts', async (req: Request, res: Response) => {
    try {
      const { locationName, country, usAqi, dominantPollutant, customQuery } = req.body as {
        locationName?: string;
        country?: string;
        usAqi?: number | null;
        dominantPollutant?: string;
        customQuery?: string;
      };

      if (!locationName?.trim()) {
        res.status(400).json({ error: 'Location name is required for live environmental search.' });
        return;
      }

      const ai = getAiClient();
      const placeLabel = [locationName.trim(), country?.trim()].filter(Boolean).join(', ');
      const prompt = customQuery?.trim()
        ? `Search current web sources for "${customQuery.trim()}" related to air quality, wildfire smoke, pollen, or environmental health advisories near ${placeLabel}. Provide a concise, factual 3-bullet summary citing only verified recent facts.`
        : `Search current web reports for active air quality advisories, wildfire smoke plumes, urban smog alerts, pollen counts, or public environmental health notices in ${placeLabel} (current US AQI: ${usAqi ?? 'Unavailable'}, primary pollutant: ${dominantPollutant ?? 'N/A'}). Provide a concise 3-4 bullet factual briefing with practical commuter context.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];
      for (const chunk of chunks) {
        const web = (chunk as { web?: { uri?: string; title?: string } }).web;
        if (web?.uri && !seenUris.has(web.uri)) {
          seenUris.add(web.uri);
          sources.push({
            title: web.title || web.uri,
            uri: web.uri,
          });
        }
      }

      res.json({
        summary: response.text ?? 'No live web alerts found.',
        sources,
        searchedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Grounded search failed';
      res.status(500).json({ error: message });
    }
  });

  // Cloud SQL Authenticated Routes
  app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@aura.local`;
      const displayName =
        typeof req.body?.displayName === 'string' ? req.body.displayName : req.user!.name;
      const preferredDemographic =
        typeof req.body?.preferredDemographic === 'string'
          ? req.body.preferredDemographic
          : undefined;
      const user = await getOrCreateUser(uid, email, displayName, preferredDemographic);
      res.json({ user });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Profile synchronization failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/history/logs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const logs = await listExposureLogsForUid(req.user!.uid);
      res.json({ logs });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load exposure logs.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/history/logs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body as {
        cityName?: string;
        country?: string | null;
        latitude?: number;
        longitude?: number;
        usAqi?: number | null;
        category?: string;
        dominantPollutant?: string;
        pm25?: number | null;
        ozone?: number | null;
        no2?: number | null;
        demographic?: string;
        activity?: string;
        advisorySummary?: string;
      };

      if (
        !body.cityName ||
        typeof body.latitude !== 'number' ||
        typeof body.longitude !== 'number' ||
        !body.category ||
        !body.dominantPollutant
      ) {
        res.status(400).json({ error: 'Invalid exposure log payload.' });
        return;
      }

      const log = await createExposureLogForUid(
        req.user!.uid,
        req.user!.email || `${req.user!.uid}@aura.local`,
        req.user!.name,
        {
          cityName: body.cityName,
          country: body.country ?? null,
          latitude: body.latitude,
          longitude: body.longitude,
          usAqi: body.usAqi ?? null,
          category: body.category,
          dominantPollutant: body.dominantPollutant,
          pm25: body.pm25 ?? null,
          ozone: body.ozone ?? null,
          no2: body.no2 ?? null,
          demographic: body.demographic ?? 'general',
          activity: body.activity ?? 'Daily routine',
          advisorySummary: body.advisorySummary ?? 'Logged environmental snapshot.',
        }
      );
      res.status(201).json({ log });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to record exposure log.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/history/logs/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Valid numeric log id is required.' });
        return;
      }
      const deleted = await deleteExposureLogForUid(req.user!.uid, id);
      res.json({ deleted });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to delete exposure log.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/history/benchmarks', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const runs = await listBenchmarkRunsForUid(req.user!.uid);
      res.json({ runs });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load benchmark runs.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/history/benchmarks', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body as {
        promptTitle?: string;
        averageScore?: number;
        totalCases?: number;
        passedCases?: number;
        resultsSummary?: unknown;
      };

      if (
        !body.promptTitle ||
        typeof body.averageScore !== 'number' ||
        typeof body.totalCases !== 'number' ||
        typeof body.passedCases !== 'number'
      ) {
        res.status(400).json({ error: 'Invalid benchmark run payload.' });
        return;
      }

      const serializedSummary =
        typeof body.resultsSummary === 'string'
          ? body.resultsSummary
          : body.resultsSummary !== undefined && body.resultsSummary !== null
            ? JSON.stringify(body.resultsSummary)
            : '';

      const run = await createBenchmarkRunForUid(
        req.user!.uid,
        req.user!.email || `${req.user!.uid}@aura.local`,
        req.user!.name,
        {
          promptTitle: body.promptTitle,
          averageScore: body.averageScore,
          totalCases: body.totalCases,
          passedCases: body.passedCases,
          resultsSummary: serializedSummary,
        }
      );
      res.status(201).json({ run });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to save benchmark run.';
      res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url ?? '').split('?')[0];
    if (pathname === '/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (clientWs) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let liveSessionPromise: Promise<void> | null = null;
    let isClosing = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const startLiveSession = (initPayload?: {
      airQuality?: AirQualitySnapshot | null;
      demographic?: DemographicProfile;
      voiceName?: string;
    }): Promise<void> => {
      if (liveSessionPromise) return liveSessionPromise;

      liveSessionPromise = (async () => {
        try {
          const ai = getAiClient();
          const aq = initPayload?.airQuality;
          const demographicDesc = getDemographicContext(initPayload?.demographic ?? 'general');
          const telemetryContext = aq
            ? `LIVE ENVIRONMENTAL CONTEXT:
Location: ${aq.location.name}${aq.location.country ? `, ${aq.location.country}` : ''}
US AQI: ${aq.usAqi ?? 'Unavailable'} (${aq.category})
Dominant Pollutant: ${aq.dominantPollutant.symbol} (${aq.dominantPollutant.value ?? 'Unavailable'} ${aq.dominantPollutant.unit})
PM2.5: ${aq.pollutants.pm2_5 ?? 'Unavailable'} µg/m³, PM10: ${aq.pollutants.pm10 ?? 'Unavailable'} µg/m³, Ozone O₃: ${aq.pollutants.ozone ?? 'Unavailable'} µg/m³, NO₂: ${aq.pollutants.nitrogen_dioxide ?? 'Unavailable'} µg/m³
Weather: Temp ${aq.weather.temperature ?? 'Unavailable'}°C, Humidity ${aq.weather.humidity ?? 'Unavailable'}%, Wind ${aq.weather.windSpeed ?? 'Unavailable'} km/h
Resident Profile: ${demographicDesc}`
            : `Resident Profile: ${demographicDesc}. Telemetry is not yet loaded.`;

          const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
          const voiceName =
            initPayload?.voiceName && allowedVoices.has(initPayload.voiceName)
              ? initPayload.voiceName
              : 'Zephyr';

          const session = await ai.live.connect({
            model: 'gemini-3.8-live',
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              },
              systemInstruction: `You are "Aura", a calm, expert Urban Environmental Health & Air Quality Voice Advisor.
Respond concisely in spoken natural language (2–4 clear sentences per turn unless asked for more detail).
Strictly rely on the live telemetry below, never fabricate missing sensor readings, never diagnose illness or prescribe medications, and remind users with severe respiratory symptoms to seek medical care.\n\n${telemetryContext}`,
            },
            callbacks: {
              onopen: () => {
                sendJson({ status: 'connected' });
              },
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  sendJson({ inputTranscript: content.inputTranscription.text });
                }
                if (content?.outputTranscription?.text) {
                  sendJson({ outputTranscript: content.outputTranscription.text });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson({ audio: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  sendJson({ interrupted: true });
                }
                if (content?.turnComplete) {
                  sendJson({ turnComplete: true });
                }
              },
              onerror: (err) => {
                console.error('Gemini Live session error:', err);
                sendJson({ error: 'Live voice session encountered an error.' });
              },
              onclose: () => {
                if (!isClosing) {
                  sendJson({ status: 'closed' });
                }
              },
            },
          });

          if (isClosing) {
            try {
              session.close();
            } catch {
              // Ignore cleanup errors if client already disconnected
            }
            return;
          }

          liveSession = session;
        } catch (err) {
          liveSessionPromise = null;
          const message = err instanceof Error ? err.message : 'Unable to start Gemini Live session.';
          sendJson({ error: message });
        }
      })();

      return liveSessionPromise;
    };

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
          airQuality?: AirQualitySnapshot | null;
          demographic?: DemographicProfile;
          voiceName?: string;
        };

        if (msg.type === 'init') {
          if (!liveSession && !liveSessionPromise) {
            await startLiveSession(msg);
          }
          return;
        }

        if (!liveSession) {
          await startLiveSession();
        }

        if (msg.audio && liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text && liveSession) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch (err) {
        console.error('Live WS message error:', err);
      }
    });

    clientWs.on('close', () => {
      isClosing = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close cleanup errors
      }
      liveSession = null;
      liveSessionPromise = null;
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aura server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Aura server:', err);
  process.exit(1);
});
