export type AqiCategoryKey =
  | 'good'
  | 'moderate'
  | 'sensitive'
  | 'unhealthy'
  | 'very_unhealthy'
  | 'hazardous';

export interface PollutantReading {
  key: 'pm25' | 'pm10' | 'no2' | 'so2' | 'co' | 'o3';
  label: string;
  name: string;
  value: number | null;
  unit: string;
  whoGuideline: number;
  whoPeriod: '24-hour mean' | '8-hour mean';
  epaSubIndex: number | null;
  epaBasisValue: number | null;
  epaBasisUnit: string;
  epaAveragingWindow: string;
  change24h: number | null;
  change24hHours: number | null;
  description: string;
  status: 'Low' | 'Moderate' | 'Elevated' | 'High' | 'Unavailable';
}

export interface WeatherContext {
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedKmh: number | null;
  pressureHpa: number | null;
}

export interface StationReading {
  id: string;
  name: string;
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  aqi: number | null;
  category: string;
  categoryKey: AqiCategoryKey;
  dominantPollutant: string;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  o3: number | null;
  updatedAt: string;
  source: string;
  observationType: 'station_observation' | 'modeled_grid' | 'unavailable';
  observationLabel: string;
  isDemo: boolean;
  hotspotSeverity?: 'severe' | 'elevated' | 'moderate' | 'low';
  deltaFromGridMean?: number | null;
}

export interface HotspotSummary {
  severeCount: number;
  elevatedCount: number;
  peakLocation: string;
  peakAqi: number | null;
  cleanestLocation: string;
  cleanestAqi: number | null;
  spreadAqi: number | null;
  detectionNote: string;
}

export interface AirQualityAnalysis {
  summary: string;
  measuredFacts: string[];
  possibleFactors: string[];
  healthEffects: string[];
  recommendations: {
    outdoorActivity: string;
    exerciseGuidance: string;
    walkingAdvice: string;
    cyclingAdvice: string;
    maskAdvice: string;
    ventilationAdvice: string;
    disclaimer: string;
  };
}

export interface AqiCalculationBasis {
  metricLabel: string;
  value: number | null;
  unit: string;
  rolling24hPm25: number | null;
  nowCastPm25: number | null;
  dominantPollutant: string;
  dominantSubIndex: number | null;
  upstreamFeedAqi: number | null;
  explanation: string;
}

export interface CurrentAqiResponse {
  city: string;
  country: string;
  stationName: string;
  latitude: number;
  longitude: number;
  aqi: number | null;
  category: string;
  categoryKey: AqiCategoryKey;
  dominantPollutant: string;
  updatedAt: string;
  fetchedAt: string;
  source: string;
  dataKind: 'station_observation' | 'modeled_estimate' | 'cached_fallback' | 'unavailable';
  gridResolution: string;
  aqiMethodNote: string;
  aqiBasis: AqiCalculationBasis;
  stationDisclosure: string;
  hotspotSummary?: HotspotSummary;
  staleWarning?: string;
  isDemo: boolean;
  demoReason?: string;
  pollutants: PollutantReading[];
  weather: WeatherContext;
  analysis: AirQualityAnalysis;
  nearbyStations: StationReading[];
  hourlyTrend24h: Array<{
    time: string;
    label: string;
    aqi: number | null;
    pm25: number | null;
    pm10: number | null;
    no2: number | null;
    so2: number | null;
    co: number | null;
    o3: number | null;
  }>;
}

export interface CitySearchResult {
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  isPreset?: boolean;
}

export interface PredictionPoint {
  time: string;
  label: string;
  observedAqi: number | null;
  predictedAqi: number | null;
  lowerBound: number | null;
  upperBound: number | null;
  temperatureC: number | null;
  windSpeedKmh: number | null;
  isEstimate: boolean;
}

export interface FeatureImportanceItem {
  feature: string;
  label: string;
  importance: number;
}

export interface PredictionResponse {
  available: boolean;
  reason?: string;
  city: string;
  modelName: string;
  modelKind?: 'custom_ml' | 'cams_forecast' | 'unavailable';
  validationLabel?: string;
  uncertaintyNote?: string;
  trainingSamples: number;
  metrics: {
    rmse: number;
    mae: number;
    r2: number;
  } | null;
  confidenceAvailable: boolean;
  confidenceMethod: string;
  generatedAt: string;
  isDemo: boolean;
  points: PredictionPoint[];
  featureImportance: FeatureImportanceItem[];
  driverInsights?: string[];
  summaryNote: string;
}

export interface AnalyticsPoint {
  date: string;
  label: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  o3: number | null;
  compareAqi?: number | null;
  comparePm25?: number | null;
}

export interface AnalyticsResponse {
  city: string;
  compareCity: string | null;
  range: '7d' | '14d' | '30d';
  granularity: 'daily' | 'weekly' | 'monthly';
  source: string;
  isDemo: boolean;
  series: AnalyticsPoint[];
  weeklyComparison: Array<{
    period: string;
    avgAqi: number;
    maxAqi: number;
    avgPm25: number;
    avgPm10: number;
  }>;
  summary: {
    avgAqi: number | null;
    peakAqi: number | null;
    minAqi: number | null;
    goodOrModerateDays: number;
    totalPeriods: number;
  };
}

export interface AlertRule {
  id: number;
  city: string;
  threshold: number;
  enabled: boolean;
  label: string;
  createdAt: string;
}

export interface AlertEvent {
  id: number;
  city: string;
  alertType: 'threshold_exceeded' | 'worsening_trend' | 'forecast_escalation';
  severity: 'warning' | 'critical';
  message: string;
  aqiValue: number | null;
  thresholdValue: number | null;
  dataSourceKind: 'modeled_estimate' | 'station_observation';
  acknowledged: boolean;
  createdAt: string;
}

export interface MultiCityComparisonItem {
  city: string;
  aqi: number | null;
  category: string;
  categoryKey: AqiCategoryKey;
  dominantPollutant: string;
  pm25: number | null;
  pm10: number | null;
  pm25Change24h: number | null;
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedKmh: number | null;
  dataKind: CurrentAqiResponse['dataKind'];
  source: string;
  updatedAt: string;
}

export interface MultiCityComparisonResponse {
  generatedAt: string;
  sourceNote: string;
  cleanestCity: { city: string; aqi: number } | null;
  mostPollutedCity: { city: string; aqi: number } | null;
  cities: MultiCityComparisonItem[];
  trend7d: Array<{
    date: string;
    label: string;
    Delhi?: number | null;
    Mumbai?: number | null;
    Lucknow?: number | null;
    Noida?: number | null;
    Bengaluru?: number | null;
  }>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}
