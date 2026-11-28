import { relations } from 'drizzle-orm';
import {
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  preferredDemographic: text('preferred_demographic').default('general'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const exposureLogs = pgTable('exposure_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  cityName: text('city_name').notNull(),
  country: text('country'),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  usAqi: integer('us_aqi'),
  category: text('category').notNull(),
  dominantPollutant: text('dominant_pollutant').notNull(),
  pm25: doublePrecision('pm25'),
  ozone: doublePrecision('ozone'),
  no2: doublePrecision('no2'),
  demographic: text('demographic').notNull(),
  activity: text('activity').notNull(),
  advisorySummary: text('advisory_summary').notNull(),
  loggedAt: timestamp('logged_at').defaultNow().notNull(),
});

export const benchmarkRuns = pgTable('benchmark_runs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  promptTitle: text('prompt_title').notNull(),
  averageScore: integer('average_score').notNull(),
  totalCases: integer('total_cases').notNull(),
  passedCases: integer('passed_cases').notNull(),
  resultsSummary: text('results_summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  exposureLogs: many(exposureLogs),
  benchmarkRuns: many(benchmarkRuns),
}));

export const exposureLogsRelations = relations(exposureLogs, ({ one }) => ({
  user: one(users, {
    fields: [exposureLogs.userId],
    references: [users.id],
  }),
}));

export const benchmarkRunsRelations = relations(benchmarkRuns, ({ one }) => ({
  user: one(users, {
    fields: [benchmarkRuns.userId],
    references: [users.id],
  }),
}));
