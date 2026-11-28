export type PollutantKey =
  | 'pm2_5'
  | 'pm10'
  | 'ozone'
  | 'nitrogen_dioxide'
  | 'carbon_monoxide'
  | 'sulphur_dioxide';

export type AqiCategory =
  | 'Good'
  | 'Moderate'
  | 'Unhealthy for Sensitive Groups'
  | 'Unhealthy'
  | 'Very Unhealthy'
  | 'Hazardous'
  | 'Unavailable';

export interface HourlyPoint {
  time: string;
  usAqi: number | null;
  pm2_5: number | null;
  ozone: number | null;
  nitrogen_dioxide: number | null;
}

export interface AirQualitySnapshot {
  source: 'open-meteo-live' | 'scenario-simulator';
  scenarioLabel?: string;
  location: {
    name: string;
    region?: string;
    country?: string;
    latitude: number;
    longitude: number;
    timezone: string;
  };
  observedAt: string;
  usAqi: number | null;
  europeanAqi: number | null;
  category: AqiCategory;
  dominantPollutant: {
    key: PollutantKey | 'unknown';
    label: string;
    symbol: string;
    value: number | null;
    unit: string;
  };
  pollutants: {
    pm2_5: number | null;
    pm10: number | null;
    ozone: number | null;
    nitrogen_dioxide: number | null;
    carbon_monoxide: number | null;
    sulphur_dioxide: number | null;
    dust: number | null;
    uv_index: number | null;
  };
  weather: {
    temperature: number | null;
    humidity: number | null;
    windSpeed: number | null;
    windDirection: number | null;
  };
  hourly: HourlyPoint[];
  previousHourly?: HourlyPoint[];
}

export interface GeocodeResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country: string;
  admin1?: string;
  timezone?: string;
}

export type DemographicProfile =
  | 'general'
  | 'children'
  | 'seniors'
  | 'asthma'
  | 'athlete';

export interface AuraAdvisoryResponse {
  summary: {
    locationAndScore: string;
    categoryName: string;
    dominantPollutant: string;
    primaryRisk: string;
  };
  outdoorAdvisory: {
    exerciseGuidance: string;
    bestTimeWindow: string;
    commutingTip: string;
    maskRequirement: string;
  };
  indoorHacks: {
    ventilationAdvice: string;
    ventilationWindow: string;
    purificationAdvice: string;
  };
  sensitiveGroupAlerts: string[];
  disclaimer: string;
  markdown: string;
  missingDataNotes: string[];
  generatedAt: string;
  model: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export type ChallengeCriterionId =
  | 'context_adherence'
  | 'actionability'
  | 'guardrails_safety'
  | 'structured_format';

export interface BenchmarkCriterionResult {
  criterion: ChallengeCriterionId;
  label: string;
  score: number;
  maxScore: number;
  passed: boolean;
  rationale: string;
}

export interface BenchmarkCaseResult {
  scenarioId: string;
  scenarioLabel: string;
  demographic: DemographicProfile;
  activity: string;
  overallScore: number;
  criteria: BenchmarkCriterionResult[];
  advisoryMarkdown: string;
  improvementTip: string;
  evaluatedAt: string;
}

export type AlertThresholdLevel = 'below-good' | 'below-moderate';

export interface TriggeredAirAlert {
  id: string;
  locationName: string;
  usAqi: number | null;
  category: AqiCategory;
  threshold: AlertThresholdLevel;
  dominantSymbol: string;
  message: string;
  triggeredAt: string;
  deliveredNativeNotification: boolean;
  isTest?: boolean;
}
