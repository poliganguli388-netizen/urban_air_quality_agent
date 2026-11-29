import { GoogleGenAI } from '@google/genai';
import type {
  AirQualitySnapshot,
  AqiCategory,
  DemographicProfile,
  PollutantKey,
} from '../types/airQuality.ts';

export const MODEL_NAME = 'gemini-4-hydrogen';

export const DEFAULT_SYSTEM_PROMPT = `You are "Aura", an expert Urban Environmental Health & Air Quality Advisor. Your mission is to provide accurate, hyper-local, and actionable guidance to help city residents protect their health and reduce pollution exposure.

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

export function getAiClient(): GoogleGenAI {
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

export function classifyUsAqi(aqi: number | null): AqiCategory {
  if (aqi === null || Number.isNaN(aqi)) return 'Unavailable';
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Moderate';
  if (aqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (aqi <= 200) return 'Unhealthy';
  if (aqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

export function determineDominantPollutant(pollutants: {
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
    aqi100Ref: number;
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
    if (typeof spec.value === 'number' && !Number.isNaN(spec.value) && spec.value >= 0) {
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

export function getDemographicContext(demographic: DemographicProfile): string {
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

export function parseJsonSafely<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}
