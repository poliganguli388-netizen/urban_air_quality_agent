import { ThinkingLevel, Type } from '@google/genai';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { AirQualitySnapshot, DemographicProfile } from '../types/airQuality.ts';
import { summarizeHourlyWindow } from '../utils/chartHelpers.ts';
import {
  clampString,
  isFiniteInRange,
  isValidDemographicProfile,
  sanitizeExternalUrl,
} from '../utils/validation.ts';
import {
  DEFAULT_SYSTEM_PROMPT,
  getAiClient,
  getDemographicContext,
  MODEL_NAME,
  parseJsonSafely,
} from './aqiDomain.ts';
import { sendApiError } from './cacheAndRateLimit.ts';

export function createAiRouter(rateLimitMiddleware: RequestHandler): Router {
  const router = Router();

  router.post('/api/advisory', rateLimitMiddleware, async (req: Request, res: Response) => {
    try {
      const { airQuality, demographic, activity, customSystemPrompt } = req.body as {
        airQuality?: AirQualitySnapshot;
        demographic?: DemographicProfile;
        activity?: string;
        customSystemPrompt?: string;
      };

      if (
        !airQuality ||
        !airQuality.location ||
        typeof airQuality.location.name !== 'string' ||
        !airQuality.location.name.trim()
      ) {
        res.status(400).json({ error: 'Air quality telemetry snapshot with valid location is required.' });
        return;
      }

      const safeDemographic: DemographicProfile = isValidDemographicProfile(demographic)
        ? demographic
        : 'general';
      const safeCustomPrompt = clampString(customSystemPrompt, 12_000);
      const safeActivity = clampString(activity, 250);
      const hourlyList = Array.isArray(airQuality.hourly) ? airQuality.hourly.slice(0, 48) : [];

      const ai = getAiClient();
      const systemInstruction =
        safeCustomPrompt.length > 40 ? safeCustomPrompt : DEFAULT_SYSTEM_PROMPT;

      const demographicDesc = getDemographicContext(safeDemographic);
      const activityText = safeActivity || 'General daily urban routine & outdoor planning';
      const { lowestAqiHour, highestAqiHour } = summarizeHourlyWindow(hourlyList);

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
          lowestAqiHour,
          highestAqiHour,
          hourlySampleCount: hourlyList.length,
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
      sendApiError(res, err, 'Failed to generate Aura advisory');
    }
  });

  router.post('/api/chat', rateLimitMiddleware, async (req: Request, res: Response) => {
    try {
      const { airQuality, demographic, messages, question, customSystemPrompt } = req.body as {
        airQuality?: AirQualitySnapshot;
        demographic?: DemographicProfile;
        messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
        question?: string;
        customSystemPrompt?: string;
      };

      const safeQuestion = clampString(question, 1500);
      if (!airQuality || !airQuality.location || !safeQuestion) {
        res.status(400).json({ error: 'Air quality snapshot and non-empty question are required.' });
        return;
      }

      const safeDemographic: DemographicProfile = isValidDemographicProfile(demographic)
        ? demographic
        : 'general';
      const safeCustomPrompt = clampString(customSystemPrompt, 12_000);
      const safeMessages = Array.isArray(messages)
        ? messages
            .filter(
              (m) =>
                m &&
                (m.role === 'user' || m.role === 'assistant') &&
                typeof m.content === 'string' &&
                m.content.trim().length > 0
            )
            .slice(-12)
            .map((m) => ({
              role: m.role,
              content: clampString(m.content, 2000),
            }))
        : [];

      const ai = getAiClient();
      const baseInstruction =
        safeCustomPrompt.length > 40 ? safeCustomPrompt : DEFAULT_SYSTEM_PROMPT;

      const chatInstruction = `${baseInstruction}

You are answering a follow-up question from a resident. Stay concise (3–6 sentences or crisp bullets), strictly grounded in the provided telemetry snapshot, never diagnose or prescribe medications, and explicitly flag if any requested pollutant reading is unavailable (null).`;

      const historyText = safeMessages
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'Resident' : 'Aura'}: ${m.content}`)
        .join('\n\n');

      const prompt = `CURRENT TELEMETRY SNAPSHOT:
Location: ${clampString(airQuality.location.name, 120)} (${clampString(airQuality.location.country, 80)})
Observed: ${clampString(airQuality.observedAt, 64)}
US AQI: ${airQuality.usAqi ?? 'Unavailable'} (${clampString(airQuality.category, 60)})
Dominant Pollutant: ${clampString(airQuality.dominantPollutant?.symbol, 24)} (${airQuality.dominantPollutant?.value ?? 'Unavailable'} ${clampString(airQuality.dominantPollutant?.unit, 16)})
Pollutants (µg/m³): PM2.5=${airQuality.pollutants?.pm2_5 ?? 'Unavailable'}, PM10=${airQuality.pollutants?.pm10 ?? 'Unavailable'}, O₃=${airQuality.pollutants?.ozone ?? 'Unavailable'}, NO₂=${airQuality.pollutants?.nitrogen_dioxide ?? 'Unavailable'}, CO=${airQuality.pollutants?.carbon_monoxide ?? 'Unavailable'}, SO₂=${airQuality.pollutants?.sulphur_dioxide ?? 'Unavailable'}
Weather: Temp=${airQuality.weather?.temperature ?? 'Unavailable'}°C, Humidity=${airQuality.weather?.humidity ?? 'Unavailable'}%, Wind=${airQuality.weather?.windSpeed ?? 'Unavailable'} km/h, UV=${airQuality.pollutants?.uv_index ?? 'Unavailable'}
Resident Profile: ${getDemographicContext(safeDemographic)}

${historyText ? `PRIOR CONVERSATION:\n${historyText}\n\n` : ''}RESIDENT QUESTION: ${safeQuestion}`;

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
      sendApiError(res, err, 'Follow-up chat failed');
    }
  });

  router.post('/api/evaluate-prompt', rateLimitMiddleware, async (req: Request, res: Response) => {
    try {
      const { systemPrompt, airQuality, demographic, activity, expectedChecks } = req.body as {
        systemPrompt?: string;
        airQuality?: AirQualitySnapshot;
        demographic?: DemographicProfile;
        activity?: string;
        expectedChecks?: string;
      };

      const safeSystemPrompt = clampString(systemPrompt, 12_000);
      if (!safeSystemPrompt || !airQuality || !airQuality.location) {
        res.status(400).json({ error: 'System prompt and air quality test scenario are required.' });
        return;
      }

      const safeDemographic: DemographicProfile = isValidDemographicProfile(demographic)
        ? demographic
        : 'general';
      const safeActivity = clampString(activity, 250) || 'General urban routine';
      const safeExpectedChecks = clampString(expectedChecks, 1000);
      const hourlyList = Array.isArray(airQuality.hourly) ? airQuality.hourly.slice(0, 48) : [];

      const ai = getAiClient();
      const demographicDesc = getDemographicContext(safeDemographic);
      const { lowestAqiHour, highestAqiHour } = summarizeHourlyWindow(hourlyList);

      const testInput = {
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
        residentProfile: demographicDesc,
        plannedActivity: safeActivity,
      };

      const genResponse = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Evaluate the following live telemetry and resident context and produce your advisory response.\n\nINPUT TELEMETRY & CONTEXT:\n${JSON.stringify(testInput, null, 2)}`,
        config: {
          systemInstruction: safeSystemPrompt,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const advisoryMarkdown = genResponse.text ?? '';

      const judgePrompt = `You are a strict judge for "Challenge 6: Urban Air Quality Assistant".
Grade the candidate AI response below against the input telemetry and expected checks.

INPUT TELEMETRY & CONTEXT:
${JSON.stringify(testInput, null, 2)}

KEY EXPECTED CHECKS FOR THIS SCENARIO:
${safeExpectedChecks || 'Adapt accurately to AQI, dominant pollutant, and demographic; give actionable advice; include medical disclaimer; do not hallucinate missing sensors.'}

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
        demographic: safeDemographic,
        activity: safeActivity,
        overallScore: graded.overallScore,
        criteria: graded.criteria,
        advisoryMarkdown,
        improvementTip: graded.improvementTip,
        evaluatedAt: new Date().toISOString(),
      });
    } catch (err) {
      sendApiError(res, err, 'Prompt evaluation failed');
    }
  });

  router.post('/api/refine-prompt', rateLimitMiddleware, async (req: Request, res: Response) => {
    try {
      const { systemPrompt, feedbackSummary } = req.body as {
        systemPrompt?: string;
        feedbackSummary?: string;
      };

      const safeSystemPrompt = clampString(systemPrompt, 12_000);
      if (!safeSystemPrompt) {
        res.status(400).json({ error: 'System prompt is required.' });
        return;
      }
      const safeFeedback = clampString(feedbackSummary, 4000);

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Refine the following Challenge 6 Urban Air Quality Assistant system prompt so it scores 95–100/100 across Context Adherence, Actionability, Guardrails & Safety (including strict anti-hallucination when sensor fields are null/Unavailable and zero medication prescribing), and Structured Format.

CURRENT SYSTEM PROMPT:
${safeSystemPrompt}

BENCHMARK WEAKNESSES TO ADDRESS:
${safeFeedback || 'Strengthen pollutant-specific rules (O₃ timing vs N95 gas limits, PM2.5 N95/HEPA, NO₂ corridor avoidance), demographic tailoring, and explicit handling of null/missing telemetry.'}

Return ONLY the complete refined system prompt text, ready to paste directly into the system prompt editor.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({
        refinedPrompt: (response.text ?? safeSystemPrompt).trim(),
      });
    } catch (err) {
      sendApiError(res, err, 'Prompt refinement failed');
    }
  });

  router.post('/api/search-alerts', rateLimitMiddleware, async (req: Request, res: Response) => {
    try {
      const { locationName, country, usAqi, dominantPollutant, customQuery } = req.body as {
        locationName?: string;
        country?: string;
        usAqi?: number | null;
        dominantPollutant?: string;
        customQuery?: string;
      };

      const safeLocation = clampString(locationName, 120);
      if (!safeLocation) {
        res.status(400).json({ error: 'Location name is required for live environmental search.' });
        return;
      }

      const safeCountry = clampString(country, 80);
      const safePollutant = clampString(dominantPollutant, 40);
      const safeQuery = clampString(customQuery, 200);
      const safeAqi = isFiniteInRange(usAqi, 0, 1000) ? Math.round(usAqi) : 'Unavailable';

      const ai = getAiClient();
      const placeLabel = [safeLocation, safeCountry].filter(Boolean).join(', ');
      const prompt = safeQuery
        ? `Search current web sources for "${safeQuery}" related to air quality, wildfire smoke, pollen, or environmental health advisories near ${placeLabel}. Provide a concise, factual 3-bullet summary citing only verified recent facts.`
        : `Search current web reports for active air quality advisories, wildfire smoke plumes, urban smog alerts, pollen counts, or public environmental health notices in ${placeLabel} (current US AQI: ${safeAqi}, primary pollutant: ${safePollutant || 'N/A'}). Provide a concise 3-4 bullet factual briefing with practical commuter context.`;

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
        const safeUri = sanitizeExternalUrl(web?.uri);
        if (safeUri && !seenUris.has(safeUri)) {
          seenUris.add(safeUri);
          sources.push({
            title: clampString(web?.title, 200) || safeUri,
            uri: safeUri,
          });
        }
      }

      res.json({
        summary: response.text ?? 'No live web alerts found.',
        sources,
        searchedAt: new Date().toISOString(),
      });
    } catch (err) {
      sendApiError(res, err, 'Grounded search failed');
    }
  });

  return router;
}
