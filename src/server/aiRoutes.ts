import { ThinkingLevel } from '@google/genai';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { AirQualitySnapshot, DemographicProfile } from '../types/airQuality.ts';
import { clampString, isFiniteInRange, isValidDemographicProfile } from '../utils/validation.ts';
import {
  ADVISORY_RESPONSE_SCHEMA,
  buildAdvisoryPromptPayload,
  buildChatPrompt,
  buildEvaluationTestInput,
  buildJudgePrompt,
  extractGroundedSources,
  JUDGE_RESPONSE_SCHEMA,
} from './aiSchemas.ts';
import {
  DEFAULT_SYSTEM_PROMPT,
  getAiClient,
  MODEL_NAME,
  parseJsonSafely,
} from './aqiDomain.ts';
import { sendApiError } from './cacheAndRateLimit.ts';

export interface AiModelClient {
  models: {
    generateContent: (params: Record<string, unknown>) => Promise<{
      text?: string;
      candidates?: Array<{
        groundingMetadata?: {
          groundingChunks?: unknown[];
        };
      }>;
    }>;
  };
}

export function createAiRouter(
  rateLimitMiddleware: RequestHandler,
  aiClientProvider: () => AiModelClient = () => getAiClient() as unknown as AiModelClient
): Router {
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
        res
          .status(400)
          .json({ error: 'Air quality telemetry snapshot with valid location is required.' });
        return;
      }

      const safeDemographic: DemographicProfile = isValidDemographicProfile(demographic)
        ? demographic
        : 'general';
      const safeCustomPrompt = clampString(customSystemPrompt, 12_000);
      const safeActivity = clampString(activity, 250);

      const ai = aiClientProvider();
      const systemInstruction =
        safeCustomPrompt.length > 40 ? safeCustomPrompt : DEFAULT_SYSTEM_PROMPT;
      const promptPayload = buildAdvisoryPromptPayload(airQuality, safeDemographic, safeActivity);

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Analyze this real-time environmental telemetry and resident context, then produce Aura's structured environmental health advisory JSON. Remember: if any pollutant or metric is null, explicitly note it as unavailable and never invent values.\n\nTELEMETRY & CONTEXT:\n${JSON.stringify(promptPayload, null, 2)}`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: ADVISORY_RESPONSE_SCHEMA,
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

      const ai = aiClientProvider();
      const baseInstruction =
        safeCustomPrompt.length > 40 ? safeCustomPrompt : DEFAULT_SYSTEM_PROMPT;

      const chatInstruction = `${baseInstruction}

You are answering a follow-up question from a resident. Stay concise (3–6 sentences or crisp bullets), strictly grounded in the provided telemetry snapshot, never diagnose or prescribe medications, and explicitly flag if any requested pollutant reading is unavailable (null).`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: buildChatPrompt(airQuality, safeDemographic, safeMessages, safeQuestion),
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

      const ai = aiClientProvider();
      const testInput = buildEvaluationTestInput(airQuality, safeDemographic, safeActivity);

      const genResponse = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Evaluate the following live telemetry and resident context and produce your advisory response.\n\nINPUT TELEMETRY & CONTEXT:\n${JSON.stringify(testInput, null, 2)}`,
        config: {
          systemInstruction: safeSystemPrompt,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const advisoryMarkdown = genResponse.text ?? '';

      const judgeResponse = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: buildJudgePrompt(testInput, safeExpectedChecks, advisoryMarkdown),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: JUDGE_RESPONSE_SCHEMA,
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

      const ai = aiClientProvider();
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

      const ai = aiClientProvider();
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
      res.json({
        summary: response.text ?? 'No live web alerts found.',
        sources: extractGroundedSources(chunks),
        searchedAt: new Date().toISOString(),
      });
    } catch (err) {
      sendApiError(res, err, 'Grounded search failed');
    }
  });

  return router;
}
