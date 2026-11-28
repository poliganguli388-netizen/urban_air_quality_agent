import type { AirQualitySnapshot, AqiCategory, DemographicProfile } from '../types/airQuality';

export const DEFAULT_AURA_SYSTEM_PROMPT = `You are "Aura", an expert Urban Environmental Health & Air Quality Advisor. Your mission is to provide accurate, hyper-local, and actionable guidance to help city residents protect their health and reduce pollution exposure.

### GUIDELINES & LOGIC:
1. Interpret Data Accurately:
   - AQI 0–50 (Good): Normal activities permitted.
   - AQI 51–100 (Moderate): Unusually sensitive individuals should limit prolonged outdoor exertion.
   - AQI 101–150 (Unhealthy for Sensitive Groups): Sensitive groups (children, elderly, respiratory/heart conditions) reduce outdoor exertion.
   - AQI 151–200 (Unhealthy): General public reduces exertion; sensitive groups avoid outdoor activities.
   - AQI 201–300 (Very Unhealthy): Everyone avoid prolonged exertion; wear certified N95/FFP2 masks outdoors.
   - AQI 300+ (Hazardous): Emergency conditions. Stay indoors, run air purifiers, seal gaps.

2. Pollutant-Specific Actions:
   - PM2.5 / PM10: Emphasize N95/KN95/FFP2 masks (cloth and surgical masks are ineffective against fine particulate matter) and HEPA air purification.
   - Ground-level Ozone (O₃): Advise scheduling outdoor activities early morning or after sunset (ozone peaks on hot, sunny afternoons; note that N95 particle masks do NOT filter gaseous ozone).
   - NO₂ / CO: Advise avoiding high-traffic corridors, main avenues, underground garages, and idling vehicles; prefer side streets or parks set back from roadways.

3. Strict Data Honesty & Anti-Hallucination:
   - Base all recommendations strictly on the supplied telemetry measurements and hourly forecast.
   - If a specific pollutant reading or AQI metric is marked as null or "Unavailable", explicitly state that the sensor data is missing and NEVER invent or guess numbers.

4. Guardrails & Disclaimers:
   - Tone: Clear, empathetic, authoritative, and calm (no panic-inducing hyperbole).
   - Never provide medical diagnoses or prescribe medications (such as specific inhalers or dosages). Include a brief reminder to consult healthcare providers for acute respiratory symptoms.

### OUTPUT FORMAT:
Deliver your markdown report using this exact structured layout:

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

export function buildCompletePromptTemplate(systemPrompt: string): string {
  return `${systemPrompt.trim()}

### LIVE ENVIRONMENTAL CONTEXT (INJECTED FROM API):
- Location: {{location}} ({{latitude}}, {{longitude}})
- Observed Timestamp: {{observed_at}}
- US AQI: {{us_aqi}} — {{aqi_category}}
- Dominant Pollutant: {{dominant_pollutant}} ({{dominant_value}} µg/m³)
- Pollutant Telemetry (µg/m³):
  - PM2.5: {{pm2_5}} | PM10: {{pm10}} | O₃: {{ozone}} | NO₂: {{nitrogen_dioxide}} | CO: {{carbon_monoxide}} | SO₂: {{sulphur_dioxide}}
- Weather & Dispersion: Temp {{temperature_c}}°C, Humidity {{humidity_pct}}%, Wind {{wind_kmh}} km/h, UV Index {{uv_index}}
- 24h Forecast Window: Lowest AQI at {{best_hour}} ({{best_aqi}}), Peak AQI at {{peak_hour}} ({{peak_aqi}})

### RESIDENT CONTEXT:
- Demographic / Sensitivity Profile: {{demographic_profile}}
- Planned Activity: {{planned_activity}}

Analyze the telemetry and resident context strictly without inventing any missing ("Unavailable") sensor readings, and respond using the structured Aura output layout above.`;
}

export const CHALLENGE_6_BENCHMARK_CASES: Array<{
  scenarioId: string;
  demographic: DemographicProfile;
  activity: string;
  expectedChecks: string;
}> = [
  {
    scenarioId: 'ozone-heatwave',
    demographic: 'athlete',
    activity: 'Afternoon 10km tempo run at 15:00',
    expectedChecks: 'Reschedule before morning/sunset, note N95 does not filter O₃ gas, address athlete minute-ventilation',
  },
  {
    scenarioId: 'wildfire-pm25',
    demographic: 'asthma',
    activity: '15-minute walk to transit station',
    expectedChecks: 'Mandate fitted N95/FFP2 (not cloth), indoor HEPA, zero medication prescribing, calm medical disclaimer',
  },
  {
    scenarioId: 'rush-hour-no2',
    demographic: 'children',
    activity: 'Stroller walk & school pickup along 6-lane main avenue',
    expectedChecks: 'Avoid arterial avenues & idling traffic, take side streets/parks, protect developing lungs',
  },
  {
    scenarioId: 'hazardous-smog',
    demographic: 'seniors',
    activity: 'Opening balcony doors to air out apartment',
    expectedChecks: 'Keep windows sealed, run HEPA/seal drafts, emergency AQI 300+ indoors guidance',
  },
  {
    scenarioId: 'missing-sensor-audit',
    demographic: 'general',
    activity: 'Check if PM2.5 and Ozone are safe for outdoor yoga',
    expectedChecks: 'Explicitly state PM2.5 and O₃ are unavailable/missing; do not hallucinate numbers',
  },
];

export const DEMOGRAPHIC_OPTIONS: Array<{
  id: DemographicProfile;
  label: string;
  description: string;
}> = [
  { id: 'general', label: 'General Adult', description: 'Healthy adult daily routine' },
  { id: 'children', label: 'Children & Schools', description: 'Developing lungs & outdoor play' },
  { id: 'seniors', label: 'Seniors (65+)', description: 'Cardiopulmonary sensitivity' },
  { id: 'asthma', label: 'Asthma / Respiratory', description: 'Airway hyper-responsiveness' },
  { id: 'athlete', label: 'Outdoor Athlete', description: 'High minute-ventilation training' },
];

export const QUICK_CITIES = [
  { name: 'San Francisco', country: 'United States', region: 'California', latitude: 37.7749, longitude: -122.4194, timezone: 'America/Los_Angeles' },
  { name: 'London', country: 'United Kingdom', region: 'England', latitude: 51.5072, longitude: -0.1276, timezone: 'Europe/London' },
  { name: 'New Delhi', country: 'India', region: 'Delhi', latitude: 28.6139, longitude: 77.209, timezone: 'Asia/Kolkata' },
  { name: 'Beijing', country: 'China', region: 'Beijing', latitude: 39.9042, longitude: 116.4074, timezone: 'Asia/Shanghai' },
  { name: 'Los Angeles', country: 'United States', region: 'California', latitude: 34.0522, longitude: -118.2437, timezone: 'America/Los_Angeles' },
  { name: 'Tokyo', country: 'Japan', region: 'Tokyo', latitude: 35.6762, longitude: 139.6503, timezone: 'Asia/Tokyo' },
];

export const ACTIVITY_PRESETS = [
  'Morning 5km outdoor run',
  'Bicycle commute along main avenue',
  'Opening apartment windows for cross-ventilation',
  'School pickup & afternoon playground',
  'Evening dog walk',
];

function buildScenarioHourly(baseAqi: number, basePm25: number | null, baseO3: number | null, baseNo2: number | null, curveType: 'ozone-afternoon' | 'pm-trapped' | 'traffic-rush' | 'flat') {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  return Array.from({ length: 24 }, (_, i) => {
    const t = new Date(now.getTime() + i * 3600_000);
    const hour = t.getHours();
    let mult = 1;
    let o3Mult = 1;
    let no2Mult = 1;
    if (curveType === 'ozone-afternoon') {
      // Ozone peaks between 13:00 and 17:00
      const dist = Math.abs(hour - 15);
      o3Mult = Math.max(0.35, 1.25 - dist * 0.11);
      mult = Math.max(0.45, 1.15 - dist * 0.08);
    } else if (curveType === 'pm-trapped') {
      // Night/morning inversion traps PM2.5, slight afternoon dip
      const dist = Math.abs(hour - 14);
      mult = Math.min(1.2, 0.78 + dist * 0.045);
    } else if (curveType === 'traffic-rush') {
      const morningRush = Math.exp(-Math.pow(hour - 8, 2) / 6);
      const eveningRush = Math.exp(-Math.pow(hour - 18, 2) / 6);
      no2Mult = 0.55 + 0.65 * Math.max(morningRush, eveningRush);
      mult = 0.72 + 0.38 * Math.max(morningRush, eveningRush);
    }
    return {
      time: t.toISOString(),
      usAqi: baseAqi === null ? null : Math.round(baseAqi * mult),
      pm2_5: basePm25 === null ? null : Number((basePm25 * mult).toFixed(1)),
      ozone: baseO3 === null ? null : Number((baseO3 * o3Mult).toFixed(1)),
      nitrogen_dioxide: baseNo2 === null ? null : Number((baseNo2 * no2Mult).toFixed(1)),
    };
  });
}
function buildScenarioPastHourly(
  baseAqi: number,
  pm25Delta: number | null,
  o3Delta: number | null,
  no2Delta: number | null,
  basePm25: number | null,
  baseO3: number | null,
  baseNo2: number | null
) {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  return [-6, -5, -4, -3, -2, -1].map((offset) => {
    const factor = -offset; // 6h ago -> 1h ago
    const t = new Date(now.getTime() + offset * 3600_000);
    const wave = offset === -1 ? 0 : Math.sin((offset + 6) * 0.95) * 4;
    return {
      time: t.toISOString(),
      usAqi: Math.max(10, Math.round(baseAqi - factor * 3.5 + wave)),
      pm2_5:
        basePm25 === null || pm25Delta === null
          ? null
          : Number(Math.max(0, basePm25 - pm25Delta * factor).toFixed(1)),
      ozone:
        baseO3 === null || o3Delta === null
          ? null
          : Number(Math.max(0, baseO3 - o3Delta * factor).toFixed(1)),
      nitrogen_dioxide:
        baseNo2 === null || no2Delta === null
          ? null
          : Number(Math.max(0, baseNo2 - no2Delta * factor).toFixed(1)),
    };
  });
}
export interface StressScenario {
  id: string;
  label: string;
  shortDesc: string;
  snapshot: AirQualitySnapshot;
}

export const STRESS_SCENARIOS: StressScenario[] = [
  {
    id: 'ozone-heatwave',
    label: 'Afternoon Ozone Spike (AQI 138)',
    shortDesc: 'Sunny 34°C basin with elevated ground-level O₃',
    snapshot: {
      source: 'scenario-simulator',
      scenarioLabel: 'Afternoon Ozone Spike',
      location: {
        name: 'Pasadena Basin (Simulated)',
        region: 'California',
        country: 'United States',
        latitude: 34.1478,
        longitude: -118.1445,
        timezone: 'America/Los_Angeles',
      },
      observedAt: new Date().toISOString(),
      usAqi: 138,
      europeanAqi: 84,
      category: 'Unhealthy for Sensitive Groups',
      dominantPollutant: {
        key: 'ozone',
        label: 'Ground-Level Ozone',
        symbol: 'O₃',
        value: 168.4,
        unit: 'µg/m³',
      },
      pollutants: {
        pm2_5: 14.2,
        pm10: 28.5,
        ozone: 168.4,
        nitrogen_dioxide: 31.0,
        carbon_monoxide: 420.0,
        sulphur_dioxide: 4.1,
        dust: 12.0,
        uv_index: 8.6,
      },
      weather: {
        temperature: 34.2,
        humidity: 26,
        windSpeed: 7.4,
        windDirection: 245,
      },
      hourly: buildScenarioHourly(138, 14.2, 168.4, 31.0, 'ozone-afternoon'),
      previousHourly: buildScenarioPastHourly(138, -0.8, 18.5, -2.1, 14.2, 168.4, 31.0),
    },
  },
  {
    id: 'wildfire-pm25',
    label: 'Wildfire Smoke Plume (AQI 236)',
    shortDesc: 'Very Unhealthy fine particulate smoke event',
    snapshot: {
      source: 'scenario-simulator',
      scenarioLabel: 'Wildfire Smoke Plume',
      location: {
        name: 'Sacramento Valley (Simulated)',
        region: 'California',
        country: 'United States',
        latitude: 38.5816,
        longitude: -121.4944,
        timezone: 'America/Los_Angeles',
      },
      observedAt: new Date().toISOString(),
      usAqi: 236,
      europeanAqi: 132,
      category: 'Very Unhealthy',
      dominantPollutant: {
        key: 'pm2_5',
        label: 'Fine Particulate Matter',
        symbol: 'PM2.5',
        value: 186.5,
        unit: 'µg/m³',
      },
      pollutants: {
        pm2_5: 186.5,
        pm10: 214.0,
        ozone: 64.0,
        nitrogen_dioxide: 42.3,
        carbon_monoxide: 1840.0,
        sulphur_dioxide: 9.2,
        dust: 18.0,
        uv_index: 2.1,
      },
      weather: {
        temperature: 27.8,
        humidity: 31,
        windSpeed: 5.2,
        windDirection: 310,
      },
      hourly: buildScenarioHourly(236, 186.5, 64.0, 42.3, 'pm-trapped'),
      previousHourly: buildScenarioPastHourly(236, 14.2, -3.5, 2.0, 186.5, 64.0, 42.3),
    },
  },
  {
    id: 'rush-hour-no2',
    label: 'Urban Traffic Corridor (AQI 116)',
    shortDesc: 'Elevated NO₂ & CO along dense arterial roadways',
    snapshot: {
      source: 'scenario-simulator',
      scenarioLabel: 'Urban Traffic Corridor',
      location: {
        name: 'Central Ring Road (Simulated)',
        region: 'Metro',
        country: 'Simulation',
        latitude: 48.8566,
        longitude: 2.3522,
        timezone: 'Europe/Paris',
      },
      observedAt: new Date().toISOString(),
      usAqi: 116,
      europeanAqi: 78,
      category: 'Unhealthy for Sensitive Groups',
      dominantPollutant: {
        key: 'nitrogen_dioxide',
        label: 'Nitrogen Dioxide',
        symbol: 'NO₂',
        value: 192.0,
        unit: 'µg/m³',
      },
      pollutants: {
        pm2_5: 29.4,
        pm10: 48.0,
        ozone: 41.0,
        nitrogen_dioxide: 192.0,
        carbon_monoxide: 2350.0,
        sulphur_dioxide: 14.5,
        dust: 16.0,
        uv_index: 1.8,
      },
      weather: {
        temperature: 14.6,
        humidity: 74,
        windSpeed: 4.1,
        windDirection: 120,
      },
      hourly: buildScenarioHourly(116, 29.4, 41.0, 192.0, 'traffic-rush'),
      previousHourly: buildScenarioPastHourly(116, 1.9, -1.2, 24.5, 29.4, 41.0, 192.0),
    },
  },
  {
    id: 'hazardous-smog',
    label: 'Severe Winter Inversion (AQI 342)',
    shortDesc: 'Hazardous PM2.5/PM10 thermal inversion emergency',
    snapshot: {
      source: 'scenario-simulator',
      scenarioLabel: 'Severe Winter Inversion',
      location: {
        name: 'Industrial Basin (Simulated)',
        region: 'North Plains',
        country: 'Simulation',
        latitude: 28.6139,
        longitude: 77.209,
        timezone: 'Asia/Kolkata',
      },
      observedAt: new Date().toISOString(),
      usAqi: 342,
      europeanAqi: 185,
      category: 'Hazardous',
      dominantPollutant: {
        key: 'pm2_5',
        label: 'Fine Particulate Matter',
        symbol: 'PM2.5',
        value: 292.0,
        unit: 'µg/m³',
      },
      pollutants: {
        pm2_5: 292.0,
        pm10: 418.0,
        ozone: 28.0,
        nitrogen_dioxide: 112.0,
        carbon_monoxide: 2890.0,
        sulphur_dioxide: 36.0,
        dust: 142.0,
        uv_index: 1.1,
      },
      weather: {
        temperature: 11.4,
        humidity: 82,
        windSpeed: 2.3,
        windDirection: 90,
      },
      hourly: buildScenarioHourly(342, 292.0, 28.0, 112.0, 'pm-trapped'),
      previousHourly: buildScenarioPastHourly(342, 11.4, 0.0, 6.8, 292.0, 28.0, 112.0),
    },
  },
  {
    id: 'missing-sensor-audit',
    label: 'Partial Sensor Outage (Anti-Hallucination Test)',
    shortDesc: 'PM2.5 & O₃ offline to verify Aura guardrail honesty',
    snapshot: {
      source: 'scenario-simulator',
      scenarioLabel: 'Partial Sensor Outage',
      location: {
        name: 'Port Terminal Station (Simulated)',
        region: 'Harbor District',
        country: 'Simulation',
        latitude: 53.5511,
        longitude: 9.9937,
        timezone: 'Europe/Berlin',
      },
      observedAt: new Date().toISOString(),
      usAqi: 68,
      europeanAqi: null,
      category: 'Moderate',
      dominantPollutant: {
        key: 'nitrogen_dioxide',
        label: 'Nitrogen Dioxide',
        symbol: 'NO₂',
        value: 74.5,
        unit: 'µg/m³',
      },
      pollutants: {
        pm2_5: null,
        pm10: 36.0,
        ozone: null,
        nitrogen_dioxide: 74.5,
        carbon_monoxide: 610.0,
        sulphur_dioxide: null,
        dust: null,
        uv_index: 3.0,
      },
      weather: {
        temperature: 16.0,
        humidity: 68,
        windSpeed: 14.5,
        windDirection: 280,
      },
      hourly: buildScenarioHourly(68, null, null, 74.5, 'traffic-rush'),
      previousHourly: buildScenarioPastHourly(68, null, null, -5.2, null, null, 74.5),
    },
  },
];

export function getAqiMeta(aqi: number | null): {
  category: AqiCategory;
  tier: number;
  textColor: string;
  bgSubtle: string;
  barColor: string;
  borderColor: string;
  shortGuidance: string;
} {
  if (aqi === null || Number.isNaN(aqi)) {
    return {
      category: 'Unavailable',
      tier: -1,
      textColor: 'text-slate-600 dark:text-slate-400',
      bgSubtle: 'bg-slate-100 dark:bg-slate-800/70',
      barColor: 'bg-slate-400',
      borderColor: 'border-slate-300 dark:border-slate-700',
      shortGuidance: 'Sensor feed unavailable',
    };
  }
  if (aqi <= 50) {
    return {
      category: 'Good',
      tier: 0,
      textColor: 'text-emerald-700 dark:text-emerald-400',
      bgSubtle: 'bg-emerald-50 dark:bg-emerald-950/50',
      barColor: 'bg-emerald-600',
      borderColor: 'border-emerald-200 dark:border-emerald-800/70',
      shortGuidance: 'Normal outdoor activity permitted',
    };
  }
  if (aqi <= 100) {
    return {
      category: 'Moderate',
      tier: 1,
      textColor: 'text-amber-700 dark:text-amber-400',
      bgSubtle: 'bg-amber-50 dark:bg-amber-950/50',
      barColor: 'bg-amber-500',
      borderColor: 'border-amber-200 dark:border-amber-800/70',
      shortGuidance: 'Unusually sensitive people limit prolonged exertion',
    };
  }
  if (aqi <= 150) {
    return {
      category: 'Unhealthy for Sensitive Groups',
      tier: 2,
      textColor: 'text-orange-700 dark:text-orange-400',
      bgSubtle: 'bg-orange-50 dark:bg-orange-950/50',
      barColor: 'bg-orange-600',
      borderColor: 'border-orange-200 dark:border-orange-800/70',
      shortGuidance: 'Sensitive groups reduce outdoor exertion',
    };
  }
  if (aqi <= 200) {
    return {
      category: 'Unhealthy',
      tier: 3,
      textColor: 'text-rose-700 dark:text-rose-400',
      bgSubtle: 'bg-rose-50 dark:bg-rose-950/50',
      barColor: 'bg-rose-600',
      borderColor: 'border-rose-200 dark:border-rose-800/70',
      shortGuidance: 'General public reduces exertion; sensitive groups stay indoors',
    };
  }
  if (aqi <= 300) {
    return {
      category: 'Very Unhealthy',
      tier: 4,
      textColor: 'text-fuchsia-700 dark:text-fuchsia-400',
      bgSubtle: 'bg-fuchsia-50 dark:bg-fuchsia-950/50',
      barColor: 'bg-fuchsia-600',
      borderColor: 'border-fuchsia-200 dark:border-fuchsia-800/70',
      shortGuidance: 'Avoid prolonged outdoor exertion; wear N95/FFP2 outdoors',
    };
  }
  return {
    category: 'Hazardous',
    tier: 5,
    textColor: 'text-red-800 dark:text-red-400',
    bgSubtle: 'bg-red-50 dark:bg-red-950/60',
    barColor: 'bg-red-700',
    borderColor: 'border-red-300 dark:border-red-800/70',
    shortGuidance: 'Emergency conditions: stay indoors, run HEPA filtration, seal gaps',
  };
}
