import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { benchmarkRuns, exposureLogs, users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  preferredDemographic?: string
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        preferredDemographic: preferredDemographic ?? 'general',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName !== undefined ? { displayName } : {}),
          ...(preferredDemographic !== undefined ? { preferredDemographic } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to synchronize user profile.', { cause: error });
  }
}

export async function listExposureLogsForUid(uid: string) {
  try {
    return await db
      .select({
        id: exposureLogs.id,
        cityName: exposureLogs.cityName,
        country: exposureLogs.country,
        latitude: exposureLogs.latitude,
        longitude: exposureLogs.longitude,
        usAqi: exposureLogs.usAqi,
        category: exposureLogs.category,
        dominantPollutant: exposureLogs.dominantPollutant,
        pm25: exposureLogs.pm25,
        ozone: exposureLogs.ozone,
        no2: exposureLogs.no2,
        demographic: exposureLogs.demographic,
        activity: exposureLogs.activity,
        advisorySummary: exposureLogs.advisorySummary,
        loggedAt: exposureLogs.loggedAt,
      })
      .from(exposureLogs)
      .innerJoin(users, eq(exposureLogs.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(exposureLogs.loggedAt))
      .limit(30);
  } catch (error) {
    console.error('Database query failed (exposure logs):', error);
    throw new Error('Unable to load exposure history.', { cause: error });
  }
}

export async function createExposureLogForUid(
  uid: string,
  email: string,
  displayName: string | null | undefined,
  payload: {
    cityName: string;
    country?: string | null;
    latitude: number;
    longitude: number;
    usAqi?: number | null;
    category: string;
    dominantPollutant: string;
    pm25?: number | null;
    ozone?: number | null;
    no2?: number | null;
    demographic: string;
    activity: string;
    advisorySummary: string;
  }
) {
  try {
    const user = await getOrCreateUser(uid, email, displayName);
    const inserted = await db
      .insert(exposureLogs)
      .values({
        userId: user.id,
        cityName: payload.cityName.slice(0, 120),
        country: payload.country ? payload.country.slice(0, 80) : null,
        latitude: payload.latitude,
        longitude: payload.longitude,
        usAqi: payload.usAqi ?? null,
        category: payload.category.slice(0, 60),
        dominantPollutant: payload.dominantPollutant.slice(0, 40),
        pm25: payload.pm25 ?? null,
        ozone: payload.ozone ?? null,
        no2: payload.no2 ?? null,
        demographic: payload.demographic.slice(0, 40),
        activity: payload.activity.slice(0, 200),
        advisorySummary: payload.advisorySummary.slice(0, 1000),
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database insert failed (exposure log):', error);
    throw new Error('Unable to record exposure log.', { cause: error });
  }
}

export async function deleteExposureLogForUid(uid: string, logId: number) {
  try {
    const userRows = await db.select({ id: users.id }).from(users).where(eq(users.uid, uid)).limit(1);
    const user = userRows[0];
    if (!user) return false;

    const deleted = await db
      .delete(exposureLogs)
      .where(and(eq(exposureLogs.id, logId), eq(exposureLogs.userId, user.id)))
      .returning({ id: exposureLogs.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database delete failed (exposure log):', error);
    throw new Error('Unable to delete exposure log.', { cause: error });
  }
}

export async function listBenchmarkRunsForUid(uid: string) {
  try {
    return await db
      .select({
        id: benchmarkRuns.id,
        promptTitle: benchmarkRuns.promptTitle,
        averageScore: benchmarkRuns.averageScore,
        totalCases: benchmarkRuns.totalCases,
        passedCases: benchmarkRuns.passedCases,
        resultsSummary: benchmarkRuns.resultsSummary,
        createdAt: benchmarkRuns.createdAt,
      })
      .from(benchmarkRuns)
      .innerJoin(users, eq(benchmarkRuns.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(benchmarkRuns.createdAt))
      .limit(20);
  } catch (error) {
    console.error('Database query failed (benchmark runs):', error);
    throw new Error('Unable to load benchmark history.', { cause: error });
  }
}

export async function createBenchmarkRunForUid(
  uid: string,
  email: string,
  displayName: string | null | undefined,
  payload: {
    promptTitle: string;
    averageScore: number;
    totalCases: number;
    passedCases: number;
    resultsSummary: string;
  }
) {
  try {
    const user = await getOrCreateUser(uid, email, displayName);
    const inserted = await db
      .insert(benchmarkRuns)
      .values({
        userId: user.id,
        promptTitle: payload.promptTitle.slice(0, 120),
        averageScore: Math.round(payload.averageScore),
        totalCases: payload.totalCases,
        passedCases: payload.passedCases,
        resultsSummary: payload.resultsSummary.slice(0, 2000),
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database insert failed (benchmark run):', error);
    throw new Error('Unable to save benchmark run.', { cause: error });
  }
}
