import { Router, type Response } from 'express';
import {
  createBenchmarkRunForUid,
  createExposureLogForUid,
  deleteExposureLogForUid,
  getOrCreateUser,
  listBenchmarkRunsForUid,
  listExposureLogsForUid,
} from '../db/repositories.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  clampString,
  isFiniteInRange,
  isValidDemographicProfile,
  validateCoordinates,
} from '../utils/validation.ts';
import { sendApiError } from './cacheAndRateLimit.ts';

export function createHistoryRouter(): Router {
  const router = Router();

  router.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@aura.local`;
      const displayName = clampString(req.body?.displayName, 120) || req.user!.name;
      const preferredDemographic = isValidDemographicProfile(req.body?.preferredDemographic)
        ? req.body.preferredDemographic
        : undefined;
      const user = await getOrCreateUser(uid, email, displayName, preferredDemographic);
      res.json({ user });
    } catch (error: unknown) {
      sendApiError(res, error, 'Profile synchronization failed.');
    }
  });

  router.get('/api/history/logs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const logs = await listExposureLogsForUid(req.user!.uid);
      res.json({ logs });
    } catch (error: unknown) {
      sendApiError(res, error, 'Failed to load exposure logs.');
    }
  });

  router.post('/api/history/logs', requireAuth, async (req: AuthRequest, res: Response) => {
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

      const cityName = clampString(body.cityName, 120);
      const category = clampString(body.category, 60);
      const dominantPollutant = clampString(body.dominantPollutant, 40);
      const coords = validateCoordinates(body.latitude, body.longitude);

      if (!cityName || !coords || !category || !dominantPollutant) {
        res.status(400).json({ error: 'Invalid exposure log payload.' });
        return;
      }

      const optionalFinite = (val: unknown, min: number, max: number): number | null =>
        isFiniteInRange(val, min, max) ? val : null;

      const log = await createExposureLogForUid(
        req.user!.uid,
        req.user!.email || `${req.user!.uid}@aura.local`,
        req.user!.name,
        {
          cityName,
          country: body.country ? clampString(body.country, 80) : null,
          latitude: coords.lat,
          longitude: coords.lon,
          usAqi: optionalFinite(body.usAqi, 0, 1000),
          category,
          dominantPollutant,
          pm25: optionalFinite(body.pm25, 0, 5000),
          ozone: optionalFinite(body.ozone, 0, 5000),
          no2: optionalFinite(body.no2, 0, 5000),
          demographic: isValidDemographicProfile(body.demographic) ? body.demographic : 'general',
          activity: clampString(body.activity, 250) || 'Daily routine',
          advisorySummary: clampString(body.advisorySummary, 2000) || 'Logged environmental snapshot.',
        }
      );
      res.status(201).json({ log });
    } catch (error: unknown) {
      sendApiError(res, error, 'Failed to record exposure log.');
    }
  });

  router.delete('/api/history/logs/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Valid numeric log id is required.' });
        return;
      }
      const deleted = await deleteExposureLogForUid(req.user!.uid, id);
      res.json({ deleted });
    } catch (error: unknown) {
      sendApiError(res, error, 'Failed to delete exposure log.');
    }
  });

  router.get('/api/history/benchmarks', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const runs = await listBenchmarkRunsForUid(req.user!.uid);
      res.json({ runs });
    } catch (error: unknown) {
      sendApiError(res, error, 'Failed to load benchmark runs.');
    }
  });

  router.post('/api/history/benchmarks', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body as {
        promptTitle?: string;
        averageScore?: number;
        totalCases?: number;
        passedCases?: number;
        resultsSummary?: unknown;
      };

      const promptTitle = clampString(body.promptTitle, 120);
      if (
        !promptTitle ||
        !isFiniteInRange(body.averageScore, 0, 100) ||
        !Number.isInteger(body.totalCases) ||
        !isFiniteInRange(body.totalCases, 1, 100) ||
        !Number.isInteger(body.passedCases) ||
        !isFiniteInRange(body.passedCases, 0, body.totalCases!)
      ) {
        res.status(400).json({ error: 'Invalid benchmark run payload.' });
        return;
      }

      const rawSummary =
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
          promptTitle,
          averageScore: body.averageScore,
          totalCases: body.totalCases!,
          passedCases: body.passedCases!,
          resultsSummary: rawSummary.slice(0, 20_000),
        }
      );
      res.status(201).json({ run });
    } catch (error: unknown) {
      sendApiError(res, error, 'Failed to save benchmark run.');
    }
  });

  return router;
}
