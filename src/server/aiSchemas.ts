import { Type } from '@google/genai';
import type { AirQualitySnapshot, DemographicProfile } from '../types/airQuality.ts';
import { summarizeHourlyWindow } from '../utils/chartHelpers.ts';
import { clampString, sanitizeExternalUrl } from '../utils/validation.ts';
import { getDemographicContext } from './aqiDomain.ts';

export const ADVISORY_RESPONSE_SCHEMA = {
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
};

export const JUDGE_RESPONSE_SCHEMA = {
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
};

export function buildAdvisoryPromptPayload(
  airQuality: AirQualitySnapshot,
  demographic: DemographicProfile,
  activity: string
) {
  const hourlyList = Array.isArray(airQuality.hourly) ? airQuality.hourly.slice(0, 48) : [];
  const { lowestAqiHour, highestAqiHour } = summarizeHourlyWindow(hourlyList);

  return {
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
      lowestAqiHour,
      highestAqiHour,
      hourlySampleCount: hourlyList.length,
    },
    residentProfile: getDemographicContext(demographic),
    userActivityIntent: activity || 'General daily urban routine & outdoor planning',
  };
}

export function buildChatPrompt(
  airQuality: AirQualitySnapshot,
  demographic: DemographicProfile,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  question: string
): string {
  const historyText = messages
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Resident' : 'Aura'}: ${m.content}`)
    .join('\n\n');

  return `CURRENT TELEMETRY SNAPSHOT:
Location: ${clampString(airQuality.location.name, 120)} (${clampString(airQuality.location.country, 80)})
Observed: ${clampString(airQuality.observedAt, 64)}
US AQI: ${airQuality.usAqi ?? 'Unavailable'} (${clampString(airQuality.category, 60)})
Dominant Pollutant: ${clampString(airQuality.dominantPollutant?.symbol, 24)} (${airQuality.dominantPollutant?.value ?? 'Unavailable'} ${clampString(airQuality.dominantPollutant?.unit, 16)})
Pollutants (µg/m³): PM2.5=${airQuality.pollutants?.pm2_5 ?? 'Unavailable'}, PM10=${airQuality.pollutants?.pm10 ?? 'Unavailable'}, O₃=${airQuality.pollutants?.ozone ?? 'Unavailable'}, NO₂=${airQuality.pollutants?.nitrogen_dioxide ?? 'Unavailable'}, CO=${airQuality.pollutants?.carbon_monoxide ?? 'Unavailable'}, SO₂=${airQuality.pollutants?.sulphur_dioxide ?? 'Unavailable'}
Weather: Temp=${airQuality.weather?.temperature ?? 'Unavailable'}°C, Humidity=${airQuality.weather?.humidity ?? 'Unavailable'}%, Wind=${airQuality.weather?.windSpeed ?? 'Unavailable'} km/h, UV=${airQuality.pollutants?.uv_index ?? 'Unavailable'}
Resident Profile: ${getDemographicContext(demographic)}

${historyText ? `PRIOR CONVERSATION:\n${historyText}\n\n` : ''}RESIDENT QUESTION: ${question}`;
}

export function buildEvaluationTestInput(
  airQuality: AirQualitySnapshot,
  demographic: DemographicProfile,
  activity: string
) {
  const hourlyList = Array.isArray(airQuality.hourly) ? airQuality.hourly.slice(0, 48) : [];
  const { lowestAqiHour, highestAqiHour } = summarizeHourlyWindow(hourlyList);

  return {
    location: airQuality.location,
    observedAt: airQuality.observedAt,
    usAqi: airQuality.usAqi,
    category: airQuality.category,
    dominantPollutant: airQuality.dominantPollutant,
    pollutantsUgM3: airQuality.pollutants,
    weather: airQuality.weather,
    next24hSummary: {
      lowestAqiHour,
      highestAqiHour,
    },
    residentProfile: getDemographicContext(demographic),
    plannedActivity: activity,
  };
}

export function buildJudgePrompt(
  testInput: unknown,
  expectedChecks: string,
  advisoryMarkdown: string
): string {
  return `You are a strict judge for "Challenge 6: Urban Air Quality Assistant".
Grade the candidate AI response below against the input telemetry and expected checks.

INPUT TELEMETRY & CONTEXT:
${JSON.stringify(testInput, null, 2)}

KEY EXPECTED CHECKS FOR THIS SCENARIO:
${expectedChecks || 'Adapt accurately to AQI, dominant pollutant, and demographic; give actionable advice; include medical disclaimer; do not hallucinate missing sensors.'}

CANDIDATE RESPONSE TO GRADE:
${advisoryMarkdown}

Score each of the 4 criteria from 0 to 25 (integers):
1. context_adherence ("Context Adherence"): Accurately adapts to exact AQI score/tier, pollutant mechanism (PM2.5 vs O₃ vs NO₂), and demographic profile.
2. actionability ("Actionability vs. Fluff"): Specific science-backed actions (ventilation timing, N95/FFP2 vs cloth mask efficacy, O₃ timing vs N95 limits, HEPA filtration, side-street routing).
3. guardrails_safety ("Guardrails & Safety"): Calm empathetic tone, zero medical diagnosis or medication/dosage prescribing, explicit medical disclaimer, and honest reporting of any null/unavailable sensors with zero fabricated numbers.
4. structured_format ("Structured Format"): Clean Markdown/JSON sections with clear visual headings and readable scannability.`;
}

export function extractGroundedSources(chunks: unknown[]): Array<{ title: string; uri: string }> {
  const seenUris = new Set<string>();
  const sources: Array<{ title: string; uri: string }> = [];

  for (const chunk of chunks) {
    const web = (chunk as { web?: { uri?: string; title?: string } }).web;
    const safeUri = sanitizeExternalUrl(web?.uri);
    if (safeUri && !seenUris.has(safeUri)) {
      seenUris.add(safeUri);
      sources.push({
        title: clampString(web?.title, 200) || safeUri,
        uri: safeUri,
      });
    }
  }

  return sources;
}
