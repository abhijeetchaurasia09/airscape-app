import type {
  AirQualityAnalysis,
  AlertEvent,
  AnalyticsPoint,
  AnalyticsResponse,
  AqiCategoryKey,
  CitySearchResult,
  CurrentAqiResponse,
  HotspotSummary,
  MultiCityComparisonItem,
  MultiCityComparisonResponse,
  PollutantReading,
  PredictionResponse,
  StationReading,
  WeatherContext,
} from '../../src/types/aqi.ts';
import {
  getAlertEvents,
  getAlertRules,
  getHistoricalReadings,
  PRESET_CITIES,
  PRESET_STATIONS,
  recordAlertEventIfNew,
  saveReadingsBatch,
  type PresetStationSeed,
} from '../db.ts';
import {
  trainAndPredict24hAqi,
  type ForecastWeatherSlot,
  type HourlyTrainingObservation,
} from '../ml/randomForest.ts';

export class CityNotFoundError extends Error {
  statusCode = 404;
  constructor(message: string) {
    super(message);
    this.name = 'CityNotFoundError';
  }
}

const OPEN_METEO_TIMEZONE = 'Asia/Kolkata';
const OPEN_METEO_UTC_OFFSET = '+05:30';

function ensureUtcIso(ts: string | undefined | null, defaultOffset = 'Z'): string {
  if (!ts || typeof ts !== 'string') return new Date().toISOString();
  const trimmed = ts.trim();
  if (/Z$|[+-]\d{2}:?\d{2}$/.test(trimmed)) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  const isoCandidate = `${withSeconds}${defaultOffset}`;
  const d = new Date(isoCandidate);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function parseOpenMeteoTimeToUtcIso(ts: string | undefined | null): string {
  return ensureUtcIso(ts, OPEN_METEO_UTC_OFFSET);
}

export function classifyAqi(aqi: number | null): { category: string; categoryKey: AqiCategoryKey } {
  if (aqi === null || Number.isNaN(aqi)) {
    return { category: 'Unavailable', categoryKey: 'moderate' };
  }
  if (aqi <= 50) return { category: 'Good', categoryKey: 'good' };
  if (aqi <= 100) return { category: 'Moderate', categoryKey: 'moderate' };
  if (aqi <= 150) return { category: 'Unhealthy for Sensitive Groups', categoryKey: 'sensitive' };
  if (aqi <= 200) return { category: 'Unhealthy', categoryKey: 'unhealthy' };
  if (aqi <= 300) return { category: 'Very Unhealthy', categoryKey: 'very_unhealthy' };
  return { category: 'Hazardous', categoryKey: 'hazardous' };
}

function roundVal(val: unknown, decimals = 1, allowNegative = false): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (!allowNegative && val < 0) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export interface Breakpoint {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
}

export function linearAqi(conc: number, bps: Breakpoint[], capAtUpper = true): number | null {
  if (!Number.isFinite(conc) || conc < 0) return null;
  for (const bp of bps) {
    if (conc >= bp.cLow && conc <= bp.cHigh) {
      return Math.round(((bp.iHigh - bp.iLow) / (bp.cHigh - bp.cLow)) * (conc - bp.cLow) + bp.iLow);
    }
  }
  const last = bps[bps.length - 1];
  if (conc > last.cHigh) {
    return capAtUpper ? last.iHigh : null;
  }
  return null;
}

// 2024 US EPA AQI Breakpoints (40 CFR Part 58 Appendix G, Table 2, effective May 6, 2024)
export const PM25_BPS: Breakpoint[] = [
  { cLow: 0, cHigh: 9.0, iLow: 0, iHigh: 50 },
  { cLow: 9.1, cHigh: 35.4, iLow: 51, iHigh: 100 },
  { cLow: 35.5, cHigh: 55.4, iLow: 101, iHigh: 150 },
  { cLow: 55.5, cHigh: 125.4, iLow: 151, iHigh: 200 },
  { cLow: 125.5, cHigh: 225.4, iLow: 201, iHigh: 300 },
  { cLow: 225.5, cHigh: 325.4, iLow: 301, iHigh: 500 },
];

export const PM10_BPS: Breakpoint[] = [
  { cLow: 0, cHigh: 54, iLow: 0, iHigh: 50 },
  { cLow: 55, cHigh: 154, iLow: 51, iHigh: 100 },
  { cLow: 155, cHigh: 254, iLow: 101, iHigh: 150 },
  { cLow: 255, cHigh: 354, iLow: 151, iHigh: 200 },
  { cLow: 355, cHigh: 424, iLow: 201, iHigh: 300 },
  { cLow: 425, cHigh: 504, iLow: 301, iHigh: 400 },
  { cLow: 505, cHigh: 604, iLow: 401, iHigh: 500 },
];

export const O3_8H_PPM_BPS: Breakpoint[] = [
  { cLow: 0, cHigh: 0.054, iLow: 0, iHigh: 50 },
  { cLow: 0.055, cHigh: 0.070, iLow: 51, iHigh: 100 },
  { cLow: 0.071, cHigh: 0.085, iLow: 101, iHigh: 150 },
  { cLow: 0.086, cHigh: 0.105, iLow: 151, iHigh: 200 },
  { cLow: 0.106, cHigh: 0.200, iLow: 201, iHigh: 300 },
];

export const O3_1H_PPM_BPS: Breakpoint[] = [
  { cLow: 0.125, cHigh: 0.164, iLow: 101, iHigh: 150 },
  { cLow: 0.165, cHigh: 0.204, iLow: 151, iHigh: 200 },
  { cLow: 0.205, cHigh: 0.404, iLow: 201, iHigh: 300 },
  { cLow: 0.405, cHigh: 0.504, iLow: 301, iHigh: 400 },
  { cLow: 0.505, cHigh: 0.604, iLow: 401, iHigh: 500 },
];

export const NO2_1H_PPB_BPS: Breakpoint[] = [
  { cLow: 0, cHigh: 53, iLow: 0, iHigh: 50 },
  { cLow: 54, cHigh: 100, iLow: 51, iHigh: 100 },
  { cLow: 101, cHigh: 360, iLow: 101, iHigh: 150 },
  { cLow: 361, cHigh: 649, iLow: 151, iHigh: 200 },
  { cLow: 650, cHigh: 1249, iLow: 201, iHigh: 300 },
  { cLow: 1250, cHigh: 1649, iLow: 301, iHigh: 400 },
  { cLow: 1650, cHigh: 2049, iLow: 401, iHigh: 500 },
];

export const SO2_1H_PPB_BPS: Breakpoint[] = [
  { cLow: 0, cHigh: 35, iLow: 0, iHigh: 50 },
  { cLow: 36, cHigh: 75, iLow: 51, iHigh: 100 },
  { cLow: 76, cHigh: 185, iLow: 101, iHigh: 150 },
  { cLow: 186, cHigh: 304, iLow: 151, iHigh: 200 },
];

export const SO2_24H_PPB_BPS: Breakpoint[] = [
  { cLow: 305, cHigh: 604, iLow: 201, iHigh: 300 },
  { cLow: 605, cHigh: 804, iLow: 301, iHigh: 400 },
  { cLow: 805, cHigh: 1004, iLow: 401, iHigh: 500 },
];

export const CO_8H_PPM_BPS: Breakpoint[] = [
  { cLow: 0, cHigh: 4.4, iLow: 0, iHigh: 50 },
  { cLow: 4.5, cHigh: 9.4, iLow: 51, iHigh: 100 },
  { cLow: 9.5, cHigh: 12.4, iLow: 101, iHigh: 150 },
  { cLow: 12.5, cHigh: 15.4, iLow: 151, iHigh: 200 },
  { cLow: 15.5, cHigh: 30.4, iLow: 201, iHigh: 300 },
  { cLow: 30.5, cHigh: 40.4, iLow: 301, iHigh: 400 },
  { cLow: 40.5, cHigh: 50.4, iLow: 401, iHigh: 500 },
];

export function truncDecimals(v: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.floor(Number((v * f).toPrecision(12))) / f;
}

// Official US EPA 12-hour NowCast algorithm (newest hour is index 0 after reverse)
// Returns full precision so per-pollutant EPA truncation (never rounding) is applied next.
export function computeEpaNowCast(chronologicalVals: Array<number | null>): number | null {
  const window12 = chronologicalVals.slice(-12).reverse(); // index 0 = most recent hour
  if (window12.length < 2) return null;
  const recent3Valid = window12
    .slice(0, 3)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  if (recent3Valid.length < 2) return null;

  const validPairs = window12
    .map((val, ageIdx) => ({ val, ageIdx }))
    .filter(
      (item): item is { val: number; ageIdx: number } =>
        typeof item.val === 'number' && Number.isFinite(item.val) && item.val >= 0
    );

  if (validPairs.length < 2) return null;
  const vals = validPairs.map((p) => p.val);
  const cMin = Math.min(...vals);
  const cMax = Math.max(...vals);
  if (cMax <= 0) return 0;

  const weightFactor = Math.max(0.5, 1 - (cMax - cMin) / cMax);
  let weightedSum = 0;
  let weightTotal = 0;
  for (const { val, ageIdx } of validPairs) {
    const w = Math.pow(weightFactor, ageIdx);
    weightedSum += val * w;
    weightTotal += w;
  }
  return weightTotal > 0 ? weightedSum / weightTotal : null;
}

// Independent rolling arithmetic mean requiring at least `minValid` valid hours in the trailing `windowHours` slots.
export function computeRollingMean(
  chronologicalVals: Array<number | null>,
  windowHours: number,
  minValid: number
): number | null {
  const slice = chronologicalVals
    .slice(-windowHours)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  if (slice.length < minValid) return null;
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

export interface EpaWindowBasis {
  pm25: { value: number | null; window: string };
  pm10: { value: number | null; window: string };
  no2: { value: number | null; window: string };
  so2: { value: number | null; window: string; rolling24hSo2?: number | null };
  co: { value: number | null; rawMean: number | null; window: string };
  o3: { value: number | null; rawMean: number | null; window: string; hourlyO3: number | null };
  rolling24hPm25: number | null;
  nowCastPm25: number | null;
}

export function buildEpaWindowBasis(
  hourlyRowsChrono: Array<{
    pm25: number | null;
    pm10: number | null;
    no2: number | null;
    so2: number | null;
    co: number | null;
    o3: number | null;
  }>,
  latest: {
    pm25: number | null;
    pm10: number | null;
    no2: number | null;
    so2: number | null;
    co: number | null;
    o3: number | null;
  }
): EpaWindowBasis {
  const pm25Series = hourlyRowsChrono.map((r) => r.pm25);
  const pm10Series = hourlyRowsChrono.map((r) => r.pm10);
  const so2Series = hourlyRowsChrono.map((r) => r.so2);
  const coSeries = hourlyRowsChrono.map((r) => r.co);
  const o3Series = hourlyRowsChrono.map((r) => r.o3);

  const rawNowCastPm25 = computeEpaNowCast(pm25Series);
  const rawRolling24hPm25 = computeRollingMean(pm25Series, 24, 18);
  const rawNowCastPm10 = computeEpaNowCast(pm10Series);
  const rawRolling24hPm10 = computeRollingMean(pm10Series, 24, 18);
  const rawRolling24hSo2 = computeRollingMean(so2Series, 24, 18);
  const rawRolling8hCo = computeRollingMean(coSeries, 8, 6);
  const rawRolling8hO3 = computeRollingMean(o3Series, 8, 6);

  const nowCastPm25 = rawNowCastPm25 !== null ? truncDecimals(rawNowCastPm25, 1) : null;
  const rolling24hPm25 = rawRolling24hPm25 !== null ? truncDecimals(rawRolling24hPm25, 1) : null;
  const nowCastPm10 = rawNowCastPm10 !== null ? truncDecimals(rawNowCastPm10, 0) : null;
  const rolling24hPm10 = rawRolling24hPm10 !== null ? truncDecimals(rawRolling24hPm10, 0) : null;

  return {
    pm25:
      nowCastPm25 !== null
        ? { value: nowCastPm25, window: '12h EPA NowCast' }
        : rolling24hPm25 !== null
          ? { value: rolling24hPm25, window: '24h rolling mean' }
          : { value: null, window: 'Unavailable (insufficient hourly history)' },
    pm10:
      nowCastPm10 !== null
        ? { value: nowCastPm10, window: '12h EPA NowCast' }
        : rolling24hPm10 !== null
          ? { value: rolling24hPm10, window: '24h rolling mean' }
          : { value: null, window: 'Unavailable (insufficient hourly history)' },
    no2: { value: latest.no2, window: '1h current' },
    so2: { value: latest.so2, window: '1h current', rolling24hSo2: rawRolling24hSo2 },
    co:
      rawRolling8hCo !== null
        ? { value: roundVal(rawRolling8hCo, 1), rawMean: rawRolling8hCo, window: '8h rolling mean' }
        : { value: null, rawMean: null, window: 'Unavailable (requires ≥6h of 8h window)' },
    o3:
      rawRolling8hO3 !== null
        ? {
            value: roundVal(rawRolling8hO3, 1),
            rawMean: rawRolling8hO3,
            window: '8h rolling mean',
            hourlyO3: latest.o3,
          }
        : {
            value: null,
            rawMean: null,
            window: 'Unavailable (requires ≥6h of 8h window)',
            hourlyO3: latest.o3,
          },
    rolling24hPm25,
    nowCastPm25,
  };
}

export function computeUsEpaSubIndices(basis: EpaWindowBasis): Record<PollutantReading['key'], number | null> {
  // Ideal gas molar volume at EPA standard 25°C, 1 atm = 24.45 L/mol
  const o3MeanUg = basis.o3.rawMean ?? basis.o3.value;
  const o3_8hPpm = o3MeanUg !== null ? truncDecimals((o3MeanUg * 24.45) / 48000, 3) : null;
  // 8h O3 defines AQI up to 300 (0.200 ppm); >= 301 is calculated using 1h O3
  const o3_8h = o3_8hPpm !== null ? linearAqi(o3_8hPpm, O3_8H_PPM_BPS, false) : null;
  const o3_1hPpm = basis.o3.hourlyO3 !== null ? truncDecimals((basis.o3.hourlyO3 * 24.45) / 48000, 3) : null;
  const o3_1h = o3_1hPpm !== null && o3_1hPpm >= 0.125 ? linearAqi(o3_1hPpm, O3_1H_PPM_BPS, true) : null;
  const o3Sub = o3_8h !== null || o3_1h !== null ? Math.max(o3_8h ?? -1, o3_1h ?? -1) : null;

  const coMeanUg = basis.co.rawMean ?? basis.co.value;
  const coPpm = coMeanUg !== null ? truncDecimals((coMeanUg * 24.45) / 28010, 1) : null;

  const no2Ppb = basis.no2.value !== null ? truncDecimals((basis.no2.value * 24.45) / 46.01, 0) : null;

  // SO2: 1-hour average defines AQI 0–200 (0–304 ppb); 24-hour average defines AQI 201–500 (305–1004 ppb)
  const so2_1hPpb = basis.so2.value !== null ? truncDecimals((basis.so2.value * 24.45) / 64.07, 0) : null;
  const so2_24hPpb =
    basis.so2.rolling24hSo2 !== null && basis.so2.rolling24hSo2 !== undefined
      ? truncDecimals((basis.so2.rolling24hSo2 * 24.45) / 64.07, 0)
      : null;
  let so2Sub: number | null = null;
  if (so2_24hPpb !== null && so2_24hPpb >= 305) {
    so2Sub = linearAqi(so2_24hPpb, SO2_24H_PPB_BPS, true);
  } else if (so2_1hPpb !== null) {
    so2Sub = so2_1hPpb <= 304 ? linearAqi(so2_1hPpb, SO2_1H_PPB_BPS, true) : 200;
  }

  return {
    pm25: basis.pm25.value !== null ? linearAqi(truncDecimals(basis.pm25.value, 1), PM25_BPS, true) : null,
    pm10: basis.pm10.value !== null ? linearAqi(truncDecimals(basis.pm10.value, 0), PM10_BPS, true) : null,
    no2: no2Ppb !== null ? linearAqi(no2Ppb, NO2_1H_PPB_BPS, true) : null,
    so2: so2Sub,
    co: coPpm !== null ? linearAqi(coPpm, CO_8H_PPM_BPS, true) : null,
    o3: o3Sub !== null && o3Sub >= 0 ? o3Sub : null,
  };
}

function getPollutantStatus(val: number | null, whoGuideline: number): PollutantReading['status'] {
  if (val === null) return 'Unavailable';
  const ratio = val / whoGuideline;
  if (ratio <= 1) return 'Low';
  if (ratio <= 2) return 'Moderate';
  if (ratio <= 4) return 'Elevated';
  return 'High';
}

function buildPollutants(
  raw: {
    pm25: number | null;
    pm10: number | null;
    no2: number | null;
    so2: number | null;
    co: number | null;
    o3: number | null;
  },
  units?: {
    pm2_5?: string;
    pm10?: string;
    nitrogen_dioxide?: string;
    sulphur_dioxide?: string;
    carbon_monoxide?: string;
    ozone?: string;
  },
  epaBasis?: EpaWindowBasis,
  changes24h?: Partial<Record<PollutantReading['key'], { delta: number | null; hours: number | null }>>
): PollutantReading[] {
  const normUnit = (u?: string) => (u && u.trim() ? u.replace('μ', 'µ') : 'µg/m³');
  const emptyBasis: EpaWindowBasis = {
    pm25: { value: null, window: 'Unavailable (requires 12h/24h window)' },
    pm10: { value: null, window: 'Unavailable (requires 12h/24h window)' },
    no2: { value: raw.no2, window: '1h current' },
    so2: { value: raw.so2, window: '1h current', rolling24hSo2: null },
    co: { value: null, rawMean: null, window: 'Unavailable (requires 8h window)' },
    o3: { value: null, rawMean: null, window: 'Unavailable (requires 8h window)', hourlyO3: raw.o3 },
    rolling24hPm25: null,
    nowCastPm25: null,
  };
  const resolvedBasis = epaBasis ?? emptyBasis;
  const subIndices = computeUsEpaSubIndices(resolvedBasis);

  return [
    {
      key: 'pm25',
      label: 'PM2.5',
      name: 'Fine Particulate Matter',
      value: raw.pm25,
      unit: normUnit(units?.pm2_5),
      whoGuideline: 15,
      whoPeriod: '24-hour mean',
      epaSubIndex: subIndices.pm25,
      epaBasisValue: resolvedBasis.pm25.value,
      epaBasisUnit: normUnit(units?.pm2_5),
      epaAveragingWindow: resolvedBasis.pm25.window,
      change24h: changes24h?.pm25?.delta ?? null,
      change24hHours: changes24h?.pm25?.hours ?? null,
      description: 'Inhalable particles under 2.5 microns that penetrate deep into lung alveoli.',
      status: getPollutantStatus(raw.pm25, 15),
    },
    {
      key: 'pm10',
      label: 'PM10',
      name: 'Coarse Particulate Matter',
      value: raw.pm10,
      unit: normUnit(units?.pm10),
      whoGuideline: 45,
      whoPeriod: '24-hour mean',
      epaSubIndex: subIndices.pm10,
      epaBasisValue: resolvedBasis.pm10.value,
      epaBasisUnit: normUnit(units?.pm10),
      epaAveragingWindow: resolvedBasis.pm10.window,
      change24h: changes24h?.pm10?.delta ?? null,
      change24hHours: changes24h?.pm10?.hours ?? null,
      description: 'Road dust, construction aerosols, and coarse suspended particles under 10 microns.',
      status: getPollutantStatus(raw.pm10, 45),
    },
    {
      key: 'no2',
      label: 'NO₂',
      name: 'Nitrogen Dioxide',
      value: raw.no2,
      unit: normUnit(units?.nitrogen_dioxide),
      whoGuideline: 25,
      whoPeriod: '24-hour mean',
      epaSubIndex: subIndices.no2,
      epaBasisValue: resolvedBasis.no2.value,
      epaBasisUnit: normUnit(units?.nitrogen_dioxide),
      epaAveragingWindow: resolvedBasis.no2.window,
      change24h: changes24h?.no2?.delta ?? null,
      change24hHours: changes24h?.no2?.hours ?? null,
      description: 'Traffic and combustion exhaust gas that irritates airways.',
      status: getPollutantStatus(raw.no2, 25),
    },
    {
      key: 'so2',
      label: 'SO₂',
      name: 'Sulfur Dioxide',
      value: raw.so2,
      unit: normUnit(units?.sulphur_dioxide),
      whoGuideline: 40,
      whoPeriod: '24-hour mean',
      epaSubIndex: subIndices.so2,
      epaBasisValue: resolvedBasis.so2.value,
      epaBasisUnit: normUnit(units?.sulphur_dioxide),
      epaAveragingWindow: resolvedBasis.so2.window,
      change24h: changes24h?.so2?.delta ?? null,
      change24hHours: changes24h?.so2?.hours ?? null,
      description: 'Industrial fuel and power generation sulfur emissions.',
      status: getPollutantStatus(raw.so2, 40),
    },
    {
      key: 'co',
      label: 'CO',
      name: 'Carbon Monoxide',
      value: raw.co,
      unit: normUnit(units?.carbon_monoxide),
      whoGuideline: 4000,
      whoPeriod: '24-hour mean',
      epaSubIndex: subIndices.co,
      epaBasisValue: resolvedBasis.co.value,
      epaBasisUnit: normUnit(units?.carbon_monoxide),
      epaAveragingWindow: resolvedBasis.co.window,
      change24h: changes24h?.co?.delta ?? null,
      change24hHours: changes24h?.co?.hours ?? null,
      description: 'Colorless gas produced by incomplete fuel combustion in vehicles and generators.',
      status: getPollutantStatus(raw.co, 4000),
    },
    {
      key: 'o3',
      label: 'O₃',
      name: 'Ground-Level Ozone',
      value: raw.o3,
      unit: normUnit(units?.ozone),
      whoGuideline: 100,
      whoPeriod: '8-hour mean',
      epaSubIndex: subIndices.o3,
      epaBasisValue: resolvedBasis.o3.value,
      epaBasisUnit: normUnit(units?.ozone),
      epaAveragingWindow: resolvedBasis.o3.window,
      change24h: changes24h?.o3?.delta ?? null,
      change24hHours: changes24h?.o3?.hours ?? null,
      description:
        'Secondary pollutant formed photochemically by sunlight during daytime hours and sometimes carried over into evening or nighttime air masses.',
      status: getPollutantStatus(raw.o3, 100),
    },
  ];
}

function determineDominantPollutant(pollutants: PollutantReading[]): { label: string; subIndex: number | null } {
  let maxSub = -1;
  let dominant = 'Unavailable';
  for (const p of pollutants) {
    if (p.epaSubIndex !== null && p.epaSubIndex > maxSub) {
      maxSub = p.epaSubIndex;
      dominant = p.label;
    }
  }
  if (dominant !== 'Unavailable') return { label: dominant, subIndex: maxSub };

  let maxRatio = -1;
  for (const p of pollutants) {
    if (p.value === null) continue;
    const ratio = p.value / p.whoGuideline;
    if (ratio > maxRatio) {
      maxRatio = ratio;
      dominant = p.label;
    }
  }
  return { label: dominant, subIndex: null };
}

const IST_TIMEZONE = 'Asia/Kolkata';

function getIstHourAndLabel(utcIso: string): { hour: number; timeLabel: string; dateTimeLabel: string } {
  const dt = new Date(utcIso);
  if (Number.isNaN(dt.getTime())) {
    return { hour: 12, timeLabel: '12:00 IST', dateTimeLabel: String(utcIso) };
  }
  const parts = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: IST_TIMEZONE,
  }).formatToParts(dt);
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '12';
  const minStr = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const hour = Number(hourStr);
  const dateTimeLabel =
    dt.toLocaleString('en-IN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: IST_TIMEZONE,
    }) + ' IST';
  return {
    hour: Number.isFinite(hour) ? hour : 12,
    timeLabel: `${hourStr.padStart(2, '0')}:${minStr.padStart(2, '0')} IST`,
    dateTimeLabel,
  };
}

function isIstOzoneDaytime(utcIso: string): boolean {
  const { hour } = getIstHourAndLabel(utcIso);
  return hour >= 7 && hour < 18;
}

function buildAnalysis(
  city: string,
  aqi: number | null,
  category: string,
  categoryKey: AqiCategoryKey,
  pollutants: PollutantReading[],
  weather: WeatherContext,
  dataKind: CurrentAqiResponse['dataKind'],
  aqiBasis?: {
    rolling24hPm25: number | null;
    nowCastPm25: number | null;
    dominantLabel: string;
    dominantSubIndex: number | null;
    observedAtIso?: string;
    isDaytime?: boolean;
  }
): AirQualityAnalysis {
  const pm25 = pollutants.find((p) => p.key === 'pm25')?.value ?? null;
  const pm10 = pollutants.find((p) => p.key === 'pm10')?.value ?? null;
  const no2 = pollutants.find((p) => p.key === 'no2')?.value ?? null;
  const o3 = pollutants.find((p) => p.key === 'o3')?.value ?? null;
  const dom = determineDominantPollutant(pollutants);
  const dominant = aqiBasis?.dominantLabel ?? dom.label;
  const dominantSub = aqiBasis?.dominantSubIndex ?? dom.subIndex;
  const qualifier = dataKind === 'station_observation' ? 'Measured' : 'Modeled';

  const measuredFacts: string[] = [];
  if (aqi !== null) {
    measuredFacts.push(
      `${qualifier} US AQI in ${city} is ${Math.round(aqi)} (${category}), driven by ${dominant}${dominantSub !== null ? ` (EPA sub-index ${dominantSub})` : ''}.`
    );
  } else {
    measuredFacts.push(`Live AQI index is currently unavailable for ${city}.`);
  }

  if (pm25 !== null) {
    const ratio = (pm25 / 15).toFixed(1);
    const nowCastNote =
      aqiBasis?.nowCastPm25 !== null && aqiBasis?.nowCastPm25 !== undefined
        ? `; 12h EPA NowCast PM2.5 is ${aqiBasis.nowCastPm25} µg/m³`
        : '';
    const rollingNote =
      aqiBasis?.rolling24hPm25 !== null && aqiBasis?.rolling24hPm25 !== undefined
        ? ` and 24h rolling mean is ${aqiBasis.rolling24hPm25} µg/m³`
        : '';
    measuredFacts.push(
      `${qualifier} hourly PM2.5 is ${pm25} µg/m³ (${ratio}x the WHO 24-hour guideline of 15 µg/m³${nowCastNote}${rollingNote}).`
    );
  }
  if (pm10 !== null) {
    measuredFacts.push(`${qualifier} hourly PM10 is ${pm10} µg/m³ (WHO 24-hour guideline: 45 µg/m³).`);
  }
  if (no2 !== null && o3 !== null) {
    measuredFacts.push(
      `${qualifier} gaseous levels show NO₂ at ${no2} µg/m³ (WHO 24-hour guideline: 25 µg/m³) and O₃ at ${o3} µg/m³ (WHO 8-hour guideline: 100 µg/m³).`
    );
  }

  const possibleFactors: string[] = [];
  if (weather.windSpeedKmh !== null && weather.windSpeedKmh < 8) {
    possibleFactors.push(
      `Low surface wind speed (${weather.windSpeedKmh} km/h) can reduce atmospheric dispersion and allow urban emissions to accumulate near ground level.`
    );
  } else if (weather.windSpeedKmh !== null && weather.windSpeedKmh >= 15) {
    possibleFactors.push(
      `Moderate-to-brisk wind (${weather.windSpeedKmh} km/h) typically supports horizontal dispersion of suspended particulates.`
    );
  }

  if (pm25 !== null && pm10 !== null && pm10 > 0) {
    const ratio = pm25 / pm10;
    if (ratio >= 0.6) {
      possibleFactors.push(
        `A high PM2.5-to-PM10 ratio (${(ratio * 100).toFixed(0)}%) commonly points toward combustion sources such as vehicular exhaust, biomass burning, or secondary aerosols rather than coarse mineral dust.`
      );
    } else {
      possibleFactors.push(
        `A larger coarse fraction (PM2.5/PM10 ratio ${(ratio * 100).toFixed(0)}%) often reflects resuspended road dust, construction activity, or windblown soil.`
      );
    }
  }

  if (no2 !== null && no2 > 35) {
    possibleFactors.push(
      `Elevated NO₂ (${no2} µg/m³) is commonly associated with dense motorized traffic corridors and urban fuel combustion.`
    );
  }
  if (o3 !== null && (o3 > 100 || dominant === 'O₃')) {
    const istInfo = aqiBasis?.observedAtIso ? getIstHourAndLabel(aqiBasis.observedAtIso) : null;
    const daytime = istInfo ? istInfo.hour >= 7 && istInfo.hour < 18 : (aqiBasis?.isDaytime ?? true);
    const timeSuffix = istInfo ? ` at ${istInfo.timeLabel}` : '';
    if (daytime) {
      possibleFactors.push(
        `Elevated daytime ozone (${o3} µg/m³${timeSuffix}) reflects photochemical formation as sunlight reacts with nitrogen oxides and volatile organic compounds.`
      );
    } else {
      possibleFactors.push(
        `Elevated ozone (${o3} µg/m³${timeSuffix}) outside peak daytime hours (07:00–18:00 IST) is not actively forming photochemically; it may be carried over from daytime production or transported from upwind air masses.`
      );
    }
  }
  if (possibleFactors.length === 0) {
    possibleFactors.push(
      'Current atmospheric estimates reflect regional background air mass conditions combined with local urban emissions.'
    );
  }

  const healthEffects: string[] = [];
  let outdoorActivity = '';
  let exerciseGuidance = '';
  let walkingAdvice = '';
  let cyclingAdvice = '';
  let maskAdvice = '';
  let ventilationAdvice = '';

  switch (categoryKey) {
    case 'good':
      healthEffects.push('Air quality poses minimal health risk for the general population.');
      outdoorActivity = 'All normal outdoor activities are suitable throughout the day.';
      exerciseGuidance = 'Ideal conditions for outdoor running, jogging, and endurance training.';
      walkingAdvice = 'Comfortable for brisk walking and outdoor errands at any hour.';
      cyclingAdvice = 'Favorable air conditions for recreational cycling and road commuting.';
      maskAdvice = 'No respiratory mask needed under current air quality conditions.';
      ventilationAdvice = 'Open windows to circulate fresh outdoor air indoors.';
      break;
    case 'moderate':
      healthEffects.push(
        'Generally fine for healthy adults; unusually sensitive groups with asthma, heart, or lung conditions may notice mild irritation and should shorten or lighten prolonged exertion.'
      );
      outdoorActivity =
        'Generally fine for healthy adults; sensitive groups (asthma, COPD, children, seniors) should shorten or lighten prolonged outdoor activity.';
      exerciseGuidance =
        'Generally fine for healthy adults; sensitive groups should shorten or lighten outdoor jogging and prefer parks away from busy roads.';
      walkingAdvice = 'Safe for regular walking; choose tree-lined streets away from diesel traffic.';
      cyclingAdvice =
        'Generally fine for healthy adults; prefer lower-traffic routes rather than congested highway corridors during rush hour.';
      maskAdvice = 'Optional for highly sensitive individuals near heavy traffic intersections.';
      ventilationAdvice = 'Ventilate during mid-afternoon when dispersion is typically stronger.';
      break;
    case 'sensitive':
      healthEffects.push(
        'Children, older adults, and people with heart or lung disease may experience airway irritation or shortness of breath during prolonged exertion.'
      );
      outdoorActivity = 'Sensitive groups should shorten prolonged outdoor stays and take frequent breaks.';
      exerciseGuidance = 'Reduce intensity or duration of outdoor jogging; shift vigorous workouts indoors if symptomatic.';
      walkingAdvice = 'Keep walks brief and lower-paced; sensitive individuals should avoid midday ozone or evening rush peaks.';
      cyclingAdvice = 'Limit high-effort cycling commutes or wear a snug valved respirator if riding along busy corridors.';
      maskAdvice = 'Consider a well-fitted N95/FFP2 mask for sensitive groups or long roadside commutes.';
      ventilationAdvice = 'Keep windows closed during peak traffic hours; run indoor HEPA filtration if available.';
      break;
    case 'unhealthy':
      healthEffects.push(
        'Everyone may begin to experience throat irritation, coughing, or fatigue; sensitive groups face heightened respiratory risk.'
      );
      outdoorActivity = 'Limit extended outdoor exposure; reschedule non-essential outdoor events.';
      exerciseGuidance = 'Move jogging and high-exertion workouts indoors to avoid deep inhalation of fine particulates.';
      walkingAdvice = 'Restrict outdoor walking to essential short trips and pause if coughing or throat irritation occurs.';
      cyclingAdvice = 'Avoid sustained outdoor cycling—elevated breathing rates markedly increase inhaled particulate dose.';
      maskAdvice = 'Wearing a certified N95/KN95/FFP2 respirator with a snug seal is advisable when commuting outdoors.';
      ventilationAdvice = 'Keep windows sealed and use indoor air purification in recirculation mode.';
      break;
    case 'very_unhealthy':
    case 'hazardous':
      healthEffects.push(
        'Significant risk of acute respiratory irritation, reduced lung function, and cardiovascular stress across the entire population.'
      );
      outdoorActivity = 'Avoid outdoor activities and remain indoors in filtered spaces whenever possible.';
      exerciseGuidance = 'Avoid all outdoor jogging and vigorous physical activity.';
      walkingAdvice = 'Avoid non-essential outdoor walking; keep essential trips as brief as possible with respiratory protection.';
      cyclingAdvice = 'Suspend outdoor cycling and choose enclosed transit until modeled AQI improves.';
      maskAdvice = 'Use a well-sealed N95/FFP2 respirator for any unavoidable time spent outdoors.';
      ventilationAdvice = 'Seal window gaps, avoid indoor combustion (incense/candles), and run HEPA purifiers continuously.';
      break;
  }

  return {
    summary:
      aqi !== null
        ? `${city} currently estimates a ${dataKind === 'station_observation' ? 'measured' : 'modeled'} US AQI of ${Math.round(aqi)} (${category}), driven by ${dominant}${dominantSub !== null ? ` (EPA sub-index ${dominantSub})` : ''}.`
        : `${city} air quality estimates are partially unavailable from upstream feeds.`,
    measuredFacts,
    possibleFactors,
    healthEffects,
    recommendations: {
      outdoorActivity,
      exerciseGuidance,
      walkingAdvice,
      cyclingAdvice,
      maskAdvice,
      ventilationAdvice,
      disclaimer:
        'Guidance is informational and based on EPA/WHO ambient exposure tiers—not medical advice or guaranteed protection. Consult a clinician for personal health conditions.',
    },
  };
}

export async function searchCities(query: string): Promise<CitySearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return PRESET_CITIES;
  }

  const lower = trimmed.toLowerCase();
  const presetMatches = PRESET_CITIES.filter(
    (c) =>
      c.name.toLowerCase().includes(lower) ||
      c.country.toLowerCase().includes(lower) ||
      (c.admin1 && c.admin1.toLowerCase().includes(lower))
  );

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      trimmed
    )}&count=8&language=en&format=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return presetMatches;

    const data = (await res.json()) as {
      results?: Array<{
        name: string;
        country?: string;
        admin1?: string;
        latitude: number;
        longitude: number;
      }>;
    };

    const apiMatches: CitySearchResult[] = (data.results ?? []).map((item) => ({
      name: item.name,
      country: item.country ?? 'Unknown',
      admin1: item.admin1,
      latitude: item.latitude,
      longitude: item.longitude,
      isPreset: false,
    }));

    const seen = new Set(presetMatches.map((c) => `${c.name.toLowerCase()}-${c.country.toLowerCase()}`));
    const merged = [...presetMatches];
    for (const item of apiMatches) {
      const key = `${item.name.toLowerCase()}-${item.country.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
    return merged.slice(0, 10);
  } catch {
    return presetMatches;
  }
}

export function resolveCityCoordinates(
  cityQuery?: string,
  latParam?: number,
  lonParam?: number
): { city: string; country: string; latitude: number; longitude: number } {
  if (
    typeof latParam === 'number' &&
    typeof lonParam === 'number' &&
    Number.isFinite(latParam) &&
    Number.isFinite(lonParam)
  ) {
    return {
      city: cityQuery?.trim() || 'Selected Location',
      country: '',
      latitude: latParam,
      longitude: lonParam,
    };
  }

  const target = (cityQuery || 'Delhi').trim().toLowerCase();
  const preset = PRESET_CITIES.find((c) => c.name.toLowerCase() === target);
  if (preset) {
    return {
      city: preset.name,
      country: preset.country,
      latitude: preset.latitude,
      longitude: preset.longitude,
    };
  }
  return {
    city: 'Delhi',
    country: 'India',
    latitude: 28.6139,
    longitude: 77.2090,
  };
}

async function resolveCityDynamically(
  cityQuery?: string,
  latParam?: number,
  lonParam?: number
): Promise<{ city: string; country: string; latitude: number; longitude: number }> {
  if (
    typeof latParam === 'number' &&
    typeof lonParam === 'number' &&
    Number.isFinite(latParam) &&
    Number.isFinite(lonParam)
  ) {
    return {
      city: cityQuery?.trim() || 'Selected Location',
      country: '',
      latitude: latParam,
      longitude: lonParam,
    };
  }

  if (!cityQuery || !cityQuery.trim()) {
    return resolveCityCoordinates(cityQuery, latParam, lonParam);
  }

  const target = cityQuery.trim();
  const preset = PRESET_CITIES.find((c) => c.name.toLowerCase() === target.toLowerCase());
  if (preset) {
    return {
      city: preset.name,
      country: preset.country,
      latitude: preset.latitude,
      longitude: preset.longitude,
    };
  }

  const matches = await searchCities(target);
  if (matches.length > 0) {
    return {
      city: matches[0].name,
      country: matches[0].country,
      latitude: matches[0].latitude,
      longitude: matches[0].longitude,
    };
  }

  throw new CityNotFoundError(
    `No matching city found for "${target}". Try searching a city name from the search dropdown.`
  );
}

function getStationSeedsForCity(city: string, country: string, lat: number, lon: number): PresetStationSeed[] {
  const key = Object.keys(PRESET_STATIONS).find((k) => k.toLowerCase() === city.toLowerCase());
  if (key) {
    return PRESET_STATIONS[key];
  }
  const slug = city.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return [
    { id: `${slug}-center`, city, stationName: `${city} Central grid point (modeled)`, country, latitude: lat, longitude: lon },
    { id: `${slug}-north`, city, stationName: `${city} North grid point (modeled)`, country, latitude: lat + 0.055, longitude: lon + 0.01 },
    { id: `${slug}-south`, city, stationName: `${city} South grid point (modeled)`, country, latitude: lat - 0.055, longitude: lon - 0.01 },
    { id: `${slug}-east`, city, stationName: `${city} East grid point (modeled)`, country, latitude: lat + 0.01, longitude: lon + 0.06 },
    { id: `${slug}-west`, city, stationName: `${city} West grid point (modeled)`, country, latitude: lat - 0.01, longitude: lon - 0.06 },
  ];
}

function formatWaqiDominantPollutant(pol?: string): string | null {
  if (!pol) return null;
  const map: Record<string, string> = {
    pm25: 'PM2.5',
    pm10: 'PM10',
    no2: 'NO₂',
    so2: 'SO₂',
    co: 'CO',
    o3: 'O₃',
  };
  return map[pol.toLowerCase()] ?? pol.toUpperCase();
}

async function fetchWaqiStationOverride(city: string): Promise<{
  aqi: number | null;
  stationName: string;
  dominantPollutant: string | null;
  updatedAt: string;
} | null> {
  const token = process.env.WAQI_API_TOKEN?.trim();
  if (!token) return null;

  try {
    const res = await fetch(
      `https://api.waqi.info/feed/${encodeURIComponent(city)}/?token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      status?: string;
      data?: {
        aqi?: number;
        dominentpol?: string;
        city?: { name?: string };
        time?: { iso?: string };
      };
    };
    if (json.status !== 'ok' || !json.data || typeof json.data.aqi !== 'number') return null;

    // Note: WAQI's `iaqi` object contains Individual AQI sub-indices, NOT physical µg/m³ concentrations.
    // We intentionally only use WAQI for the station AQI, name, dominant pollutant, and timestamp
    // so AQI sub-indices are never mixed with µg/m³ pollutant concentrations.
    return {
      aqi: roundVal(json.data.aqi, 0),
      stationName: json.data.city?.name || `${city} Primary Station`,
      dominantPollutant: formatWaqiDominantPollutant(json.data.dominentpol),
      updatedAt: ensureUtcIso(json.data.time?.iso),
    };
  } catch {
    return null;
  }
}

async function fetchWaqiBoundsStations(
  city: string,
  country: string,
  lat: number,
  lon: number
): Promise<StationReading[] | null> {
  const token = process.env.WAQI_API_TOKEN?.trim();
  if (!token) return null;

  try {
    const delta = 0.25;
    const latlng = `${(lat - delta).toFixed(4)},${(lon - delta).toFixed(4)},${(lat + delta).toFixed(4)},${(lon + delta).toFixed(4)}`;
    const res = await fetch(
      `https://api.waqi.info/v2/map/bounds?latlng=${latlng}&token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      status?: string;
      data?: Array<{
        uid: number;
        lat: number;
        lon: number;
        aqi: string;
        station?: { name?: string; time?: string };
      }>;
    };
    if (json.status !== 'ok' || !Array.isArray(json.data)) return null;

    const parsed: StationReading[] = [];
    for (const item of json.data.slice(0, 10)) {
      const numAqi = Number(item.aqi);
      if (!Number.isFinite(numAqi)) continue;
      const rounded = roundVal(numAqi, 0);
      const { category, categoryKey } = classifyAqi(rounded);
      parsed.push({
        id: `waqi-${item.uid}`,
        name: item.station?.name || `${city} Sensor #${item.uid}`,
        city,
        country,
        latitude: item.lat,
        longitude: item.lon,
        aqi: rounded,
        category,
        categoryKey,
        dominantPollutant: 'See station feed',
        pm25: null,
        pm10: null,
        no2: null,
        so2: null,
        co: null,
        o3: null,
        updatedAt: ensureUtcIso(item.station?.time),
        source: 'WAQI Ground Monitoring Network',
        observationType: 'station_observation',
        observationLabel: 'Live Ground Sensor (WAQI)',
        isDemo: false,
      });
    }
    return parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

async function fetchStationsBatch(
  seeds: PresetStationSeed[]
): Promise<{ stations: StationReading[]; isDemo: boolean; source: string }> {
  const lats = seeds.map((s) => s.latitude.toFixed(4)).join(',');
  const lons = seeds.map((s) => s.longitude.toFixed(4)).join(',');
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}&current=us_aqi,pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ozone&hourly=us_aqi,pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ozone&past_days=1&forecast_days=1&timezone=${encodeURIComponent(OPEN_METEO_TIMEZONE)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) {
    throw new Error(`Open-Meteo stations request failed with status ${res.status}`);
  }
  const raw = await res.json();
  const items: Array<{
    current_units?: {
      pm2_5?: string;
      pm10?: string;
      nitrogen_dioxide?: string;
      sulphur_dioxide?: string;
      carbon_monoxide?: string;
      ozone?: string;
    };
    current?: {
      time?: string;
      us_aqi?: number;
      pm2_5?: number;
      pm10?: number;
      nitrogen_dioxide?: number;
      sulphur_dioxide?: number;
      carbon_monoxide?: number;
      ozone?: number;
    };
    hourly?: {
      time?: string[];
      us_aqi?: Array<number | null>;
      pm2_5?: Array<number | null>;
      pm10?: Array<number | null>;
      nitrogen_dioxide?: Array<number | null>;
      sulphur_dioxide?: Array<number | null>;
      carbon_monoxide?: Array<number | null>;
      ozone?: Array<number | null>;
    };
  }> = Array.isArray(raw) ? raw : [raw];

  const nowMs = Date.now();
  const stations: StationReading[] = seeds.map((seed, idx) => {
    const item = items[idx];
    const c = item?.current;
    const hTimes = item?.hourly?.time ?? [];

    let chosenIdx = -1;
    for (let i = 0; i < hTimes.length; i++) {
      const tMs = new Date(parseOpenMeteoTimeToUtcIso(hTimes[i])).getTime();
      if (tMs <= nowMs) {
        const hasCoreVal =
          roundVal(item?.hourly?.pm2_5?.[i]) !== null ||
          roundVal(item?.hourly?.us_aqi?.[i], 0) !== null;
        if (hasCoreVal || chosenIdx === -1) {
          chosenIdx = i;
        }
      }
    }

    const stationUpdatedAt =
      chosenIdx >= 0
        ? parseOpenMeteoTimeToUtcIso(hTimes[chosenIdx])
        : c?.time && new Date(parseOpenMeteoTimeToUtcIso(c.time)).getTime() <= nowMs
          ? parseOpenMeteoTimeToUtcIso(c.time)
          : new Date(nowMs).toISOString();
    const curMs = new Date(stationUpdatedAt).getTime();

    const pm25 = chosenIdx >= 0 ? roundVal(item?.hourly?.pm2_5?.[chosenIdx]) ?? roundVal(c?.pm2_5) : roundVal(c?.pm2_5);
    const pm10 = chosenIdx >= 0 ? roundVal(item?.hourly?.pm10?.[chosenIdx]) ?? roundVal(c?.pm10) : roundVal(c?.pm10);
    const no2 =
      chosenIdx >= 0
        ? roundVal(item?.hourly?.nitrogen_dioxide?.[chosenIdx]) ?? roundVal(c?.nitrogen_dioxide)
        : roundVal(c?.nitrogen_dioxide);
    const so2 =
      chosenIdx >= 0
        ? roundVal(item?.hourly?.sulphur_dioxide?.[chosenIdx]) ?? roundVal(c?.sulphur_dioxide)
        : roundVal(c?.sulphur_dioxide);
    const co =
      chosenIdx >= 0
        ? roundVal(item?.hourly?.carbon_monoxide?.[chosenIdx], 0) ?? roundVal(c?.carbon_monoxide, 0)
        : roundVal(c?.carbon_monoxide, 0);
    const o3 = chosenIdx >= 0 ? roundVal(item?.hourly?.ozone?.[chosenIdx]) ?? roundVal(c?.ozone) : roundVal(c?.ozone);

    const pastHourly: Array<{
      pm25: number | null;
      pm10: number | null;
      no2: number | null;
      so2: number | null;
      co: number | null;
      o3: number | null;
    }> = [];
    for (let i = 0; i < hTimes.length; i++) {
      const tMs = new Date(parseOpenMeteoTimeToUtcIso(hTimes[i])).getTime();
      if (tMs <= curMs) {
        pastHourly.push({
          pm25: roundVal(item?.hourly?.pm2_5?.[i]),
          pm10: roundVal(item?.hourly?.pm10?.[i]),
          no2: roundVal(item?.hourly?.nitrogen_dioxide?.[i]),
          so2: roundVal(item?.hourly?.sulphur_dioxide?.[i]),
          co: roundVal(item?.hourly?.carbon_monoxide?.[i], 0),
          o3: roundVal(item?.hourly?.ozone?.[i]),
        });
      }
    }

    const basis = buildEpaWindowBasis(pastHourly.slice(-24), { pm25, pm10, no2, so2, co, o3 });
    const pollutants = buildPollutants({ pm25, pm10, no2, so2, co, o3 }, item?.current_units, basis);
    const dom = determineDominantPollutant(pollutants);
    const computedMaxEpa = Math.max(-1, ...pollutants.map((p) => p.epaSubIndex ?? -1));
    const hourlyAqi = chosenIdx >= 0 ? roundVal(item?.hourly?.us_aqi?.[chosenIdx], 0) : null;
    const aqi = computedMaxEpa >= 0 ? computedMaxEpa : hourlyAqi ?? roundVal(c?.us_aqi, 0);
    const { category, categoryKey } = classifyAqi(aqi);

    return {
      id: seed.id,
      name: seed.stationName,
      city: seed.city,
      country: seed.country,
      latitude: seed.latitude,
      longitude: seed.longitude,
      aqi,
      category,
      categoryKey,
      dominantPollutant: dom.label,
      pm25,
      pm10,
      no2,
      so2,
      co,
      o3,
      updatedAt: stationUpdatedAt,
      source: 'Open-Meteo CAMS (Modeled Grid)',
      observationType: 'modeled_grid',
      observationLabel: 'Modeled Atmospheric Grid (~11–40 km, Open-Meteo CAMS)',
      isDemo: false,
    };
  });

  return { stations, isDemo: false, source: 'Open-Meteo CAMS (Modeled Grid)' };
}

export async function getLiveCityAirQuality(
  cityQuery?: string,
  latParam?: number,
  lonParam?: number
): Promise<CurrentAqiResponse> {
  const loc = await resolveCityDynamically(cityQuery, latParam, lonParam);
  const seeds = getStationSeedsForCity(loc.city, loc.country, loc.latitude, loc.longitude);

  try {
    const aqiUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.latitude}&longitude=${loc.longitude}&current=us_aqi,pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ozone&hourly=us_aqi,pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ozone&past_days=5&forecast_days=2&timezone=${encodeURIComponent(OPEN_METEO_TIMEZONE)}`;
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,surface_pressure,is_day&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,surface_pressure&past_days=5&forecast_days=2&timezone=${encodeURIComponent(OPEN_METEO_TIMEZONE)}`;

    const [aqiRes, weatherSettled, stationsSettled, waqiOverride, waqiBounds] = await Promise.all([
      fetch(aqiUrl, { signal: AbortSignal.timeout(9000) }),
      fetch(weatherUrl, { signal: AbortSignal.timeout(9000) }).catch(() => null),
      fetchStationsBatch(seeds).catch(() => null),
      fetchWaqiStationOverride(loc.city),
      fetchWaqiBoundsStations(loc.city, loc.country, loc.latitude, loc.longitude),
    ]);

    if (!aqiRes.ok) {
      throw new Error(`Air quality feed returned HTTP ${aqiRes.status}`);
    }

    const aqiData = (await aqiRes.json()) as {
      timezone?: string;
      utc_offset_seconds?: number;
      current_units?: {
        pm2_5?: string;
        pm10?: string;
        nitrogen_dioxide?: string;
        sulphur_dioxide?: string;
        carbon_monoxide?: string;
        ozone?: string;
      };
      current?: {
        time?: string;
        us_aqi?: number;
        pm2_5?: number;
        pm10?: number;
        nitrogen_dioxide?: number;
        sulphur_dioxide?: number;
        carbon_monoxide?: number;
        ozone?: number;
      };
      hourly?: {
        time?: string[];
        us_aqi?: Array<number | null>;
        pm2_5?: Array<number | null>;
        pm10?: Array<number | null>;
        nitrogen_dioxide?: Array<number | null>;
        sulphur_dioxide?: Array<number | null>;
        carbon_monoxide?: Array<number | null>;
        ozone?: Array<number | null>;
      };
    };

    const weatherData =
      weatherSettled && weatherSettled.ok
        ? ((await weatherSettled.json()) as {
            current?: {
              temperature_2m?: number;
              relative_humidity_2m?: number;
              wind_speed_10m?: number;
              surface_pressure?: number;
              is_day?: number;
            };
            hourly?: {
              time?: string[];
              temperature_2m?: Array<number | null>;
              relative_humidity_2m?: Array<number | null>;
              wind_speed_10m?: Array<number | null>;
              surface_pressure?: Array<number | null>;
            };
          })
        : {};

    const cur = aqiData.current ?? {};

    // Persist past hourly observations into SQLite for analytics & ML training
    const times = aqiData.hourly?.time ?? [];
    const nowMs = Date.now();
    const wTimes = weatherData.hourly?.time ?? [];
    const wMap = new Map<string, number>();
    wTimes.forEach((t, idx) => wMap.set(parseOpenMeteoTimeToUtcIso(t), idx));

    const dbRows = [];
    const hourlyTrend24h: CurrentAqiResponse['hourlyTrend24h'] = [];
    let currentHourIdx = -1;

    for (let i = 0; i < times.length; i++) {
      const utcIso = parseOpenMeteoTimeToUtcIso(times[i]);
      const tMs = new Date(utcIso).getTime();
      if (tMs <= nowMs) {
        const hasCoreVal =
          roundVal(aqiData.hourly?.pm2_5?.[i]) !== null ||
          roundVal(aqiData.hourly?.us_aqi?.[i], 0) !== null;
        if (hasCoreVal || currentHourIdx === -1) {
          currentHourIdx = i;
        }
        const wIdx = wMap.get(utcIso);
        dbRows.push({
          cityName: loc.city,
          stationId: 'primary',
          observedAt: utcIso,
          aqi: roundVal(aqiData.hourly?.us_aqi?.[i], 0),
          pm25: roundVal(aqiData.hourly?.pm2_5?.[i]),
          pm10: roundVal(aqiData.hourly?.pm10?.[i]),
          no2: roundVal(aqiData.hourly?.nitrogen_dioxide?.[i]),
          so2: roundVal(aqiData.hourly?.sulphur_dioxide?.[i]),
          co: roundVal(aqiData.hourly?.carbon_monoxide?.[i], 0),
          o3: roundVal(aqiData.hourly?.ozone?.[i]),
          temperatureC: wIdx !== undefined ? roundVal(weatherData.hourly?.temperature_2m?.[wIdx], 1, true) : null,
          humidityPct: wIdx !== undefined ? roundVal(weatherData.hourly?.relative_humidity_2m?.[wIdx], 0) : null,
          windSpeedKmh: wIdx !== undefined ? roundVal(weatherData.hourly?.wind_speed_10m?.[wIdx]) : null,
          pressureHpa: wIdx !== undefined ? roundVal(weatherData.hourly?.surface_pressure?.[wIdx], 0) : null,
          source: 'Open-Meteo CAMS (Modeled Grid)',
        });
      }
    }

    saveReadingsBatch(dbRows);

    // Choose "current" as the latest hourly reading not in the future (<= nowMs)
    const fallbackCurIso =
      cur.time && new Date(parseOpenMeteoTimeToUtcIso(cur.time)).getTime() <= nowMs
        ? parseOpenMeteoTimeToUtcIso(cur.time)
        : new Date(nowMs).toISOString();
    const curTimeIso = currentHourIdx >= 0 ? parseOpenMeteoTimeToUtcIso(times[currentHourIdx]) : fallbackCurIso;
    const curTimeMs = new Date(curTimeIso).getTime();
    const curWeatherIdx = wMap.get(curTimeIso);

    const pm25 =
      currentHourIdx >= 0 ? roundVal(aqiData.hourly?.pm2_5?.[currentHourIdx]) ?? roundVal(cur.pm2_5) : roundVal(cur.pm2_5);
    const pm10 =
      currentHourIdx >= 0 ? roundVal(aqiData.hourly?.pm10?.[currentHourIdx]) ?? roundVal(cur.pm10) : roundVal(cur.pm10);
    const no2 =
      currentHourIdx >= 0
        ? roundVal(aqiData.hourly?.nitrogen_dioxide?.[currentHourIdx]) ?? roundVal(cur.nitrogen_dioxide)
        : roundVal(cur.nitrogen_dioxide);
    const so2 =
      currentHourIdx >= 0
        ? roundVal(aqiData.hourly?.sulphur_dioxide?.[currentHourIdx]) ?? roundVal(cur.sulphur_dioxide)
        : roundVal(cur.sulphur_dioxide);
    const co =
      currentHourIdx >= 0
        ? roundVal(aqiData.hourly?.carbon_monoxide?.[currentHourIdx], 0) ?? roundVal(cur.carbon_monoxide, 0)
        : roundVal(cur.carbon_monoxide, 0);
    const o3 =
      currentHourIdx >= 0 ? roundVal(aqiData.hourly?.ozone?.[currentHourIdx]) ?? roundVal(cur.ozone) : roundVal(cur.ozone);

    // Temporary diagnostic log for timestamp verification
    console.log('[AIRSCAPE Timestamp Debug]', {
      city: loc.city,
      currentTimeIST: getIstHourAndLabel(new Date(nowMs).toISOString()).dateTimeLabel,
      rawApiCurrentTime: cur.time ?? null,
      rawApiChosenHourlyTime: currentHourIdx >= 0 ? times[currentHourIdx] : null,
      timezoneParam: OPEN_METEO_TIMEZONE,
      apiResponseTimezone: aqiData.timezone ?? null,
      chosenIndex: currentHourIdx,
      displayedIST: getIstHourAndLabel(curTimeIso).dateTimeLabel,
    });

    const rowsUpToCurrent = dbRows.filter((r) => new Date(r.observedAt).getTime() <= curTimeMs);
    const pastRows = rowsUpToCurrent.slice(-24);

    for (const r of pastRows) {
      hourlyTrend24h.push({
        time: r.observedAt,
        label: getIstHourAndLabel(r.observedAt).timeLabel,
        aqi: r.aqi,
        pm25: r.pm25,
        pm10: r.pm10,
        no2: r.no2,
        so2: r.so2,
        co: r.co,
        o3: r.o3,
      });
    }

    // Exact 24-hour comparison (compare current hour T against T - 24h within ±30 min tolerance)
    const target24hAgoMs = curTimeMs - 24 * 3600_000;
    let row24hAgo: (typeof dbRows)[number] | undefined;
    let bestDiffMs = 31 * 60_000;
    for (const r of rowsUpToCurrent) {
      const diff = Math.abs(new Date(r.observedAt).getTime() - target24hAgoMs);
      if (diff < bestDiffMs) {
        bestDiffMs = diff;
        row24hAgo = r;
      }
    }

    const calc24hDelta = (currVal: number | null, prevVal: number | null | undefined) => {
      if (currVal === null || prevVal === null || prevVal === undefined) {
        return { delta: null, hours: null };
      }
      return { delta: roundVal(currVal - prevVal, 1, true), hours: 24 };
    };

    const changes24h = {
      pm25: calc24hDelta(pm25, row24hAgo?.pm25),
      pm10: calc24hDelta(pm10, row24hAgo?.pm10),
      no2: calc24hDelta(no2, row24hAgo?.no2),
      so2: calc24hDelta(so2, row24hAgo?.so2),
      co: calc24hDelta(co, row24hAgo?.co),
      o3: calc24hDelta(o3, row24hAgo?.o3),
    };

    // Build EPA basis strictly from valid averaging windows (12h NowCast PM2.5/PM10, 8h rolling O3/CO, 1h NO2/SO2)
    const epaBasis = buildEpaWindowBasis(pastRows, { pm25, pm10, no2, so2, co, o3 });
    const pollutants = buildPollutants(
      { pm25, pm10, no2, so2, co, o3 },
      aqiData.current_units,
      epaBasis,
      changes24h
    );

    const dom = determineDominantPollutant(pollutants);
    const computedMaxEpa = Math.max(-1, ...pollutants.map((p) => p.epaSubIndex ?? -1));
    const hourlyUpstreamAqi =
      currentHourIdx >= 0 ? roundVal(aqiData.hourly?.us_aqi?.[currentHourIdx], 0) : null;
    const upstreamFeedAqi = hourlyUpstreamAqi ?? roundVal(cur.us_aqi, 0);
    const primaryAqi = waqiOverride?.aqi ?? (computedMaxEpa >= 0 ? computedMaxEpa : upstreamFeedAqi);

    const weather: WeatherContext = {
      temperatureC:
        (curWeatherIdx !== undefined
          ? roundVal(weatherData.hourly?.temperature_2m?.[curWeatherIdx], 1, true)
          : null) ?? roundVal(weatherData.current?.temperature_2m, 1, true),
      humidityPct:
        (curWeatherIdx !== undefined
          ? roundVal(weatherData.hourly?.relative_humidity_2m?.[curWeatherIdx], 0)
          : null) ?? roundVal(weatherData.current?.relative_humidity_2m, 0),
      windSpeedKmh:
        (curWeatherIdx !== undefined ? roundVal(weatherData.hourly?.wind_speed_10m?.[curWeatherIdx]) : null) ??
        roundVal(weatherData.current?.wind_speed_10m),
      pressureHpa:
        (curWeatherIdx !== undefined
          ? roundVal(weatherData.hourly?.surface_pressure?.[curWeatherIdx], 0)
          : null) ?? roundVal(weatherData.current?.surface_pressure, 0),
    };

    const { category, categoryKey } = classifyAqi(primaryAqi);
    const dominantPollutant = waqiOverride?.dominantPollutant || dom.label;
    const dominantPollutantObj = pollutants.find((p) => p.label === dominantPollutant);
    const dominantSubIndex = waqiOverride?.aqi ?? dom.subIndex;

    const sourceLabel = waqiOverride
      ? 'WAQI Ground Station AQI + Open-Meteo CAMS Concentrations'
      : 'Open-Meteo CAMS Atmospheric Model';

    const hasWaqiStations = Boolean(waqiBounds && waqiBounds.length > 0);
    const rawStations: StationReading[] = hasWaqiStations
      ? waqiBounds!
      : stationsSettled?.stations?.length
        ? stationsSettled.stations
        : [
            {
              id: seeds[0]?.id ?? 'primary',
              name: seeds[0]?.stationName ?? `${loc.city} Central`,
              city: loc.city,
              country: loc.country,
              latitude: loc.latitude,
              longitude: loc.longitude,
              aqi: primaryAqi,
              category,
              categoryKey,
              dominantPollutant,
              pm25,
              pm10,
              no2,
              so2,
              co,
              o3,
              updatedAt: curTimeIso,
              source: 'Open-Meteo CAMS (Modeled Grid)',
              observationType: 'modeled_grid',
              observationLabel: 'Modeled Atmospheric Grid (~11–40 km, Open-Meteo CAMS)',
              isDemo: false,
            },
          ];

    const validStationAqis = rawStations
      .map((s) => s.aqi)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const stationMeanAqi =
      validStationAqis.length > 0
        ? validStationAqis.reduce((acc, v) => acc + v, 0) / validStationAqis.length
        : null;

    const resolvedStations: StationReading[] = rawStations.map((st) => {
      const val = st.aqi;
      const hotspotSeverity: StationReading['hotspotSeverity'] =
        val === null
          ? 'low'
          : val >= 201
            ? 'severe'
            : val >= 151
              ? 'elevated'
              : val >= 101
                ? 'moderate'
                : 'low';
      const deltaFromGridMean =
        val !== null && stationMeanAqi !== null ? Math.round(val - stationMeanAqi) : null;
      return {
        ...st,
        hotspotSeverity,
        deltaFromGridMean,
      };
    });

    const sortedValidStations = [...resolvedStations]
      .filter((s) => s.aqi !== null)
      .sort((a, b) => (b.aqi ?? 0) - (a.aqi ?? 0));
    const peakSt = sortedValidStations[0];
    const cleanestSt = sortedValidStations[sortedValidStations.length - 1];
    const spreadAqi =
      peakSt?.aqi !== null &&
      peakSt?.aqi !== undefined &&
      cleanestSt?.aqi !== null &&
      cleanestSt?.aqi !== undefined
        ? Math.round(peakSt.aqi - cleanestSt.aqi)
        : null;

    const hotspotSummary: HotspotSummary = {
      severeCount: resolvedStations.filter((s) => s.hotspotSeverity === 'severe').length,
      elevatedCount: resolvedStations.filter(
        (s) => s.hotspotSeverity === 'elevated' || s.hotspotSeverity === 'severe'
      ).length,
      peakLocation: peakSt?.name ?? primaryCityFallback(loc.city),
      peakAqi: peakSt?.aqi ?? primaryAqi,
      cleanestLocation: cleanestSt?.name ?? primaryCityFallback(loc.city),
      cleanestAqi: cleanestSt?.aqi ?? primaryAqi,
      spreadAqi,
      detectionNote: hasWaqiStations
        ? `Analyzed ${resolvedStations.length} physical WAQI monitoring stations across ${loc.city}; station-to-station variation is ${spreadAqi ?? 0} AQI pts.`
        : spreadAqi !== null && spreadAqi > 0
          ? `Detected ${spreadAqi} AQI pts of modeled grid variation across neighboring ~11–40 km Open-Meteo CAMS grid cells around ${loc.city}. Points inside the same cell share the exact same cell value.`
          : `All ${resolvedStations.length} modeled grid points share the same ~11–40 km Open-Meteo CAMS grid cell value (0 AQI modeled grid variation); local street-level differences require physical sensor feeds.`,
    };

    const primaryStationName =
      waqiOverride?.stationName ||
      (hasWaqiStations ? resolvedStations[0]?.name : `${loc.city} Regional Grid (${seeds[0]?.stationName ?? 'Central grid point (modeled)'})`);

    const gridResolution = hasWaqiStations
      ? 'Physical point sensors (WAQI Ground Network)'
      : '~11–40 km modeled atmospheric grid (Open-Meteo CAMS)';

    const stationDisclosure = hasWaqiStations
      ? 'Displaying live individual physical monitoring station AQI readings from the WAQI ground-sensor network.'
      : 'Physical point-sensor feeds (WAQI_API_TOKEN) are not configured. Map markers represent Open-Meteo CAMS modeled atmospheric grid estimates (~11–40 km cell resolution), not street-level physical sensors; points inside the same cell share identical values.';

    const basisMetricLabel = dominantPollutantObj?.epaAveragingWindow || epaBasis.pm25.window;
    const basisVal = dominantPollutantObj?.epaBasisValue ?? epaBasis.pm25.value;
    const basisUnit = dominantPollutantObj?.epaBasisUnit ?? 'µg/m³';

    const aqiBasisExplanation = waqiOverride
      ? `Displayed US AQI (${primaryAqi}) is reported directly by the nearest WAQI physical ground station (${dominantPollutant}). Modeled hourly pollutant cards reflect Open-Meteo CAMS (~11–40 km grid).`
      : `Modeled US AQI (${primaryAqi ?? 'N/A'}) is an atmospheric model estimate calculated from Open-Meteo CAMS inputs (not physical EPA monitoring stations). It equals the highest 2024 EPA pollutant sub-index (${dominantPollutant}${dominantSubIndex !== null ? ` = ${dominantSubIndex}` : ''}), computed using ${basisMetricLabel} (${basisVal ?? 'N/A'} ${basisUnit}) with official EPA truncation rules.`;

    const aqiMethodNote = aqiBasisExplanation;

    return {
      city: loc.city,
      country: loc.country,
      stationName: primaryStationName,
      latitude: loc.latitude,
      longitude: loc.longitude,
      aqi: primaryAqi,
      category,
      categoryKey,
      dominantPollutant,
      updatedAt: waqiOverride?.updatedAt || curTimeIso,
      fetchedAt: new Date().toISOString(),
      source: sourceLabel,
      dataKind: waqiOverride ? 'station_observation' : 'modeled_estimate',
      gridResolution,
      aqiMethodNote,
      aqiBasis: {
        metricLabel: basisMetricLabel,
        value: basisVal,
        unit: basisUnit,
        rolling24hPm25: epaBasis.rolling24hPm25,
        nowCastPm25: epaBasis.nowCastPm25,
        dominantPollutant,
        dominantSubIndex,
        upstreamFeedAqi,
        explanation: aqiBasisExplanation,
      },
      stationDisclosure,
      hotspotSummary,
      isDemo: false,
      pollutants,
      weather,
      analysis: buildAnalysis(loc.city, primaryAqi, category, categoryKey, pollutants, weather, waqiOverride ? 'station_observation' : 'modeled_estimate', {
        rolling24hPm25: epaBasis.rolling24hPm25,
        nowCastPm25: epaBasis.nowCastPm25,
        dominantLabel: dominantPollutant,
        dominantSubIndex,
        observedAtIso: waqiOverride?.updatedAt || curTimeIso,
        isDaytime: isIstOzoneDaytime(waqiOverride?.updatedAt || curTimeIso),
      }),
      nearbyStations: resolvedStations,
      hourlyTrend24h,
    };
  } catch (err) {
    // Graceful fallback: check SQLite cached readings first; otherwise return honest unavailable state (never fake values)
    const cached = getHistoricalReadings(loc.city, 25);
    if (cached.length > 0) {
      const latest = cached[cached.length - 1];
      const latestMs = new Date(latest.observed_at).getTime();
      const target24hAgoMs = latestMs - 24 * 3600_000;
      const row24hAgo = cached.find(
        (r) => Math.abs(new Date(r.observed_at).getTime() - target24hAgoMs) <= 31 * 60_000
      );
      const calcCachedDelta = (currVal: number | null, prevVal: number | null | undefined) => {
        if (currVal === null || prevVal === null || prevVal === undefined) return { delta: null, hours: null };
        return { delta: roundVal(currVal - prevVal, 1, true), hours: 24 };
      };
      const cachedChanges = {
        pm25: calcCachedDelta(latest.pm25, row24hAgo?.pm25),
        pm10: calcCachedDelta(latest.pm10, row24hAgo?.pm10),
        no2: calcCachedDelta(latest.no2, row24hAgo?.no2),
        so2: calcCachedDelta(latest.so2, row24hAgo?.so2),
        co: calcCachedDelta(latest.co, row24hAgo?.co),
        o3: calcCachedDelta(latest.o3, row24hAgo?.o3),
      };

      const cachedBasis = buildEpaWindowBasis(
        cached.map((r) => ({ pm25: r.pm25, pm10: r.pm10, no2: r.no2, so2: r.so2, co: r.co, o3: r.o3 })),
        {
          pm25: latest.pm25,
          pm10: latest.pm10,
          no2: latest.no2,
          so2: latest.so2,
          co: latest.co,
          o3: latest.o3,
        }
      );
      const pollutants = buildPollutants(
        {
          pm25: latest.pm25,
          pm10: latest.pm10,
          no2: latest.no2,
          so2: latest.so2,
          co: latest.co,
          o3: latest.o3,
        },
        undefined,
        cachedBasis,
        cachedChanges
      );
      const { category, categoryKey } = classifyAqi(latest.aqi);
      const dom = determineDominantPollutant(pollutants);
      const weather: WeatherContext = {
        temperatureC: latest.temperature_c,
        humidityPct: latest.humidity_pct,
        windSpeedKmh: latest.wind_speed_kmh,
        pressureHpa: latest.pressure_hpa,
      };
      const staleMinutes = Math.max(
        1,
        Math.round((Date.now() - latestMs) / 60000)
      );
      return {
        city: loc.city,
        country: loc.country,
        stationName: `${loc.city} City Archive (Cached)`,
        latitude: loc.latitude,
        longitude: loc.longitude,
        aqi: latest.aqi,
        category,
        categoryKey,
        dominantPollutant: dom.label,
        updatedAt: latest.observed_at,
        fetchedAt: new Date().toISOString(),
        source: `Cached SQLite Archive (${latest.source})`,
        dataKind: 'cached_fallback',
        gridResolution: 'Cached city-level grid snapshot (~11–40 km)',
        aqiMethodNote: 'Showing the most recent city-level modeled snapshot saved in SQLite prior to upstream outage.',
        aqiBasis: {
          metricLabel: cachedBasis.pm25.window,
          value: cachedBasis.pm25.value,
          unit: 'µg/m³',
          rolling24hPm25: cachedBasis.rolling24hPm25,
          nowCastPm25: cachedBasis.nowCastPm25,
          dominantPollutant: dom.label,
          dominantSubIndex: dom.subIndex,
          upstreamFeedAqi: latest.aqi,
          explanation: 'Cached historical city snapshot from SQLite; live upstream feeds are currently unreachable.',
        },
        stationDisclosure:
          'Individual station readings are unavailable while upstream feeds are unreachable. City-level cached values are not cloned onto individual stations.',
        staleWarning: `Live upstream request failed (${(err as Error).message}). Displaying stale cached city data from ${staleMinutes} min ago.`,
        isDemo: false,
        demoReason: `Live upstream request paused (${(err as Error).message}). Showing last verified city reading stored in SQLite.`,
        pollutants,
        weather,
        analysis: buildAnalysis(loc.city, latest.aqi, category, categoryKey, pollutants, weather, 'cached_fallback', {
          rolling24hPm25: cachedBasis.rolling24hPm25,
          nowCastPm25: cachedBasis.nowCastPm25,
          dominantLabel: dom.label,
          dominantSubIndex: dom.subIndex,
          observedAtIso: latest.observed_at,
          isDaytime: isIstOzoneDaytime(latest.observed_at),
        }),
        nearbyStations: [],
        hourlyTrend24h: cached.slice(-24).map((r) => ({
          time: r.observed_at,
          label: getIstHourAndLabel(r.observed_at).timeLabel,
          aqi: r.aqi,
          pm25: r.pm25,
          pm10: r.pm10,
          no2: r.no2,
          so2: r.so2,
          co: r.co,
          o3: r.o3,
        })),
      };
    }

    // Honest Unavailable state — never fabricate dummy numbers
    const emptyPollutants = buildPollutants({
      pm25: null,
      pm10: null,
      no2: null,
      so2: null,
      co: null,
      o3: null,
    });
    const emptyWeather: WeatherContext = {
      temperatureC: null,
      humidityPct: null,
      windSpeedKmh: null,
      pressureHpa: null,
    };

    return {
      city: loc.city,
      country: loc.country,
      stationName: `${loc.city} — Live Feed Unavailable`,
      latitude: loc.latitude,
      longitude: loc.longitude,
      aqi: null,
      category: 'Unavailable',
      categoryKey: 'moderate',
      dominantPollutant: 'Unavailable',
      updatedAt: new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
      source: 'Upstream Atmospheric Feed Unavailable',
      dataKind: 'unavailable',
      gridResolution: 'Unavailable',
      aqiMethodNote: 'Live atmospheric feeds are unreachable and no cached readings exist in SQLite for this city.',
      aqiBasis: {
        metricLabel: 'Unavailable',
        value: null,
        unit: 'µg/m³',
        rolling24hPm25: null,
        nowCastPm25: null,
        dominantPollutant: 'Unavailable',
        dominantSubIndex: null,
        upstreamFeedAqi: null,
        explanation: 'Live feeds are currently unreachable and no cached observations exist.',
      },
      stationDisclosure: 'Individual station observations are unavailable while upstream APIs are offline.',
      staleWarning: `Unable to retrieve live or cached data for ${loc.city} (${(err as Error).message}).`,
      isDemo: false,
      pollutants: emptyPollutants,
      weather: emptyWeather,
      analysis: buildAnalysis(loc.city, null, 'Unavailable', 'moderate', emptyPollutants, emptyWeather, 'unavailable'),
      nearbyStations: [],
      hourlyTrend24h: [],
    };
  }
}

export async function getCityPrediction(
  cityQuery?: string,
  latParam?: number,
  lonParam?: number
): Promise<PredictionResponse> {
  const loc = await resolveCityDynamically(cityQuery, latParam, lonParam);

  try {
    // Pull 7 past days + 2 future days for training + weather covariates in IST
    const aqiUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.latitude}&longitude=${loc.longitude}&hourly=us_aqi,pm2_5,pm10,nitrogen_dioxide&past_days=7&forecast_days=2&timezone=${encodeURIComponent(OPEN_METEO_TIMEZONE)}`;
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m&past_days=7&forecast_days=2&timezone=${encodeURIComponent(OPEN_METEO_TIMEZONE)}`;

    const [aqiRes, weatherRes] = await Promise.all([
      fetch(aqiUrl, { signal: AbortSignal.timeout(9000) }),
      fetch(weatherUrl, { signal: AbortSignal.timeout(9000) }).catch(() => null),
    ]);

    if (!aqiRes.ok) {
      throw new Error(`Historical feed returned HTTP ${aqiRes.status}`);
    }

    const aqiJson = (await aqiRes.json()) as {
      hourly?: {
        time?: string[];
        us_aqi?: Array<number | null>;
        pm2_5?: Array<number | null>;
        pm10?: Array<number | null>;
        nitrogen_dioxide?: Array<number | null>;
      };
    };

    const weatherJson =
      weatherRes && weatherRes.ok
        ? ((await weatherRes.json()) as {
            hourly?: {
              time?: string[];
              temperature_2m?: Array<number | null>;
              relative_humidity_2m?: Array<number | null>;
              wind_speed_10m?: Array<number | null>;
            };
          })
        : {};

    const times = aqiJson.hourly?.time ?? [];
    const wTimes = weatherJson.hourly?.time ?? [];
    const wMap = new Map<string, number>();
    wTimes.forEach((t, idx) => wMap.set(parseOpenMeteoTimeToUtcIso(t), idx));

    const nowMs = Date.now();
    let currentHourIdx = -1;
    for (let i = 0; i < times.length; i++) {
      const tMs = new Date(parseOpenMeteoTimeToUtcIso(times[i])).getTime();
      if (tMs <= nowMs) {
        const hasCoreVal =
          roundVal(aqiJson.hourly?.us_aqi?.[i], 0) !== null ||
          roundVal(aqiJson.hourly?.pm2_5?.[i]) !== null;
        if (hasCoreVal || currentHourIdx === -1) {
          currentHourIdx = i;
        }
      }
    }
    const currentHourMs =
      currentHourIdx >= 0 ? new Date(parseOpenMeteoTimeToUtcIso(times[currentHourIdx])).getTime() : nowMs;

    const history: HourlyTrainingObservation[] = [];
    const futureWeather: ForecastWeatherSlot[] = [];

    for (let i = 0; i < times.length; i++) {
      const utcIso = parseOpenMeteoTimeToUtcIso(times[i]);
      const tMs = new Date(utcIso).getTime();
      const wIdx = wMap.get(utcIso);
      const temp = wIdx !== undefined ? roundVal(weatherJson.hourly?.temperature_2m?.[wIdx], 1, true) : null;
      const hum = wIdx !== undefined ? roundVal(weatherJson.hourly?.relative_humidity_2m?.[wIdx], 0) : null;
      const wind = wIdx !== undefined ? roundVal(weatherJson.hourly?.wind_speed_10m?.[wIdx]) : null;

      if (tMs <= currentHourMs) {
        history.push({
          time: utcIso,
          aqi: roundVal(aqiJson.hourly?.us_aqi?.[i], 0),
          pm25: roundVal(aqiJson.hourly?.pm2_5?.[i]),
          pm10: roundVal(aqiJson.hourly?.pm10?.[i]),
          no2: roundVal(aqiJson.hourly?.nitrogen_dioxide?.[i]),
          temperatureC: temp,
          humidityPct: hum,
          windSpeedKmh: wind,
        });
      } else if (futureWeather.length < 24) {
        futureWeather.push({
          time: utcIso,
          temperatureC: temp,
          humidityPct: hum,
          windSpeedKmh: wind,
        });
      }
    }

    const rfResult = trainAndPredict24hAqi(history, futureWeather);

    const driverInsights: string[] = [];
    if (rfResult.available) {
      const topFeatures = rfResult.featureImportance.slice(0, 3);
      if (topFeatures.length > 0) {
        driverInsights.push(
          `Top predictive signals in the 28-tree Random Forest: ${topFeatures
            .map((f) => `${f.label} (${f.importance}%)`)
            .join(', ')}.`
        );
      }
      const observedPts = rfResult.points.filter((p) => !p.isEstimate && p.observedAqi !== null);
      const forecastPts = rfResult.points.filter((p) => p.isEstimate && p.predictedAqi !== null);
      const lastObsAqi = observedPts[observedPts.length - 1]?.observedAqi ?? null;
      const peakForecast = forecastPts.reduce(
        (max, p) => ((p.predictedAqi ?? -1) > (max?.predictedAqi ?? -1) ? p : max),
        forecastPts[0]
      );
      if (lastObsAqi !== null && peakForecast?.predictedAqi !== null && peakForecast?.predictedAqi !== undefined) {
        const diff = Math.round(peakForecast.predictedAqi - lastObsAqi);
        const peakIstTime = getIstHourAndLabel(peakForecast.time).dateTimeLabel;
        if (diff >= 12) {
          driverInsights.push(
            `Estimated 24h peak reaches ~${peakForecast.predictedAqi} AQI around ${peakIstTime} (+${diff} pts above recent modeled level), reflecting diurnal boundary-layer compression and lagged particulate persistence.`
          );
        } else if (diff <= -12) {
          driverInsights.push(
            `Forecast remains below or improves from recent AQI (${lastObsAqi} → peak ~${peakForecast.predictedAqi}), supported by afternoon mixing and dispersion.`
          );
        } else {
          driverInsights.push(
            `Forecast trajectory stays relatively range-bound around ${lastObsAqi}–${peakForecast.predictedAqi} AQI across the next 24 hours.`
          );
        }
      }
      const winds = futureWeather.map((w) => w.windSpeedKmh).filter((v): v is number => v !== null);
      if (winds.length > 0) {
        const avgWind = roundVal(winds.reduce((a, b) => a + b, 0) / winds.length, 1);
        const minWind = Math.min(...winds);
        driverInsights.push(
          avgWind !== null && avgWind < 9
            ? `Light forecasted winds (avg ${avgWind} km/h, min ${minWind} km/h) limit horizontal ventilation, elevating accumulation risk during cooler hours.`
            : `Moderate forecasted winds (avg ${avgWind} km/h) assist atmospheric dilution during daytime hours.`
        );
      }
    }

    const maeValue = rfResult.metrics?.mae ?? null;
    const validationLabel =
      maeValue !== null
        ? `Past-data chronological holdout MAE: ${maeValue} AQI pts`
        : 'Past-data MAE unavailable (insufficient validation window)';
    const uncertaintyNote = rfResult.confidenceAvailable
      ? `Uncertainty Notice: Statistical estimate from our custom Random Forest model (holdout MAE: ${maeValue ?? 'N/A'} AQI pts; 90% split-conformal band shown). Actual street-level AQI can differ due to unmodeled fires, dust events, or hyperlocal traffic.`
      : `Uncertainty Notice: Statistical estimate from our custom Random Forest model (holdout MAE: ${maeValue ?? 'N/A'} AQI pts). Insufficient holdout samples for a 90% conformal interval; actual AQI may vary with sudden local emission or weather shifts.`;

    return {
      available: rfResult.available,
      reason: rfResult.reason,
      city: loc.city,
      modelName: 'Custom Model: Random Forest Regressor (28 Decision Trees)',
      modelKind: 'custom_ml',
      validationLabel,
      uncertaintyNote,
      trainingSamples: rfResult.trainingSamples,
      metrics: rfResult.metrics,
      confidenceAvailable: rfResult.confidenceAvailable,
      confidenceMethod: rfResult.confidenceMethod,
      generatedAt: new Date().toISOString(),
      isDemo: false,
      points: rfResult.points,
      featureImportance: rfResult.featureImportance,
      driverInsights,
      summaryNote:
        'Forecast generated by a custom Random Forest regression model trained on past Open-Meteo CAMS pollutant lags and weather forecast covariates (not direct sensor measurements).',
    };
  } catch (err) {
    // Attempt SQLite fallback if live fetch fails
    const stored = getHistoricalReadings(loc.city, 240);
    if (stored.length >= 48) {
      const history: HourlyTrainingObservation[] = stored.map((r) => ({
        time: ensureUtcIso(r.observed_at),
        aqi: r.aqi,
        pm25: r.pm25,
        pm10: r.pm10,
        no2: r.no2,
        temperatureC: r.temperature_c,
        humidityPct: r.humidity_pct,
        windSpeedKmh: r.wind_speed_kmh,
      }));
      const rfResult = trainAndPredict24hAqi(history, []);
      const maeValue = rfResult.metrics?.mae ?? null;
      return {
        available: rfResult.available,
        reason: rfResult.reason,
        city: loc.city,
        modelName: 'Custom Model: Random Forest Regressor (28 Decision Trees)',
        modelKind: 'custom_ml',
        validationLabel:
          maeValue !== null
            ? `Past-data chronological holdout MAE: ${maeValue} AQI pts`
            : 'Past-data MAE unavailable',
        uncertaintyNote: `Uncertainty Notice: Statistical estimate from our custom Random Forest model trained on SQLite archive (holdout MAE: ${maeValue ?? 'N/A'} AQI pts). Live weather covariates were unavailable.`,
        trainingSamples: rfResult.trainingSamples,
        metrics: rfResult.metrics,
        confidenceAvailable: rfResult.confidenceAvailable,
        confidenceMethod: rfResult.confidenceMethod,
        generatedAt: new Date().toISOString(),
        isDemo: false,
        points: rfResult.points,
        featureImportance: rfResult.featureImportance,
        summaryNote:
          'Trained on stored SQLite archive observations using our custom Random Forest model. Predicted values are statistical estimates, not physical sensor measurements.',
      };
    }

    return {
      available: false,
      reason: `Unable to gather sufficient historical training data for ${loc.city}: ${(err as Error).message}`,
      city: loc.city,
      modelName: 'Custom Model: Random Forest Regressor',
      modelKind: 'unavailable',
      validationLabel: 'Past-data MAE unavailable (insufficient history)',
      uncertaintyNote: 'Forecast withheld because fewer than 48 valid hourly historical observations are available.',
      trainingSamples: stored.length,
      metrics: null,
      confidenceAvailable: false,
      confidenceMethod: 'Unavailable: insufficient historical observations.',
      generatedAt: new Date().toISOString(),
      isDemo: false,
      points: [],
      featureImportance: [],
      summaryNote: 'Prediction requires at least 48 hourly historical observations.',
    };
  }
}

async function fetchHistoricalSeries(
  latitude: number,
  longitude: number,
  days: number
): Promise<Array<{ date: string; aqi: number | null; pm25: number | null; pm10: number | null; no2: number | null; o3: number | null }>> {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&hourly=us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone&past_days=${days}&forecast_days=0&timezone=${encodeURIComponent(OPEN_METEO_TIMEZONE)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) {
    throw new Error(`Historical analytics feed returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    hourly?: {
      time?: string[];
      us_aqi?: Array<number | null>;
      pm2_5?: Array<number | null>;
      pm10?: Array<number | null>;
      nitrogen_dioxide?: Array<number | null>;
      ozone?: Array<number | null>;
    };
  };

  const times = data.hourly?.time ?? [];
  const byDay = new Map<
    string,
    { aqi: number[]; pm25: number[]; pm10: number[]; no2: number[]; o3: number[] }
  >();

  for (let i = 0; i < times.length; i++) {
    const dayKey = times[i].slice(0, 10);
    if (!byDay.has(dayKey)) {
      byDay.set(dayKey, { aqi: [], pm25: [], pm10: [], no2: [], o3: [] });
    }
    const bucket = byDay.get(dayKey)!;
    const aqi = data.hourly?.us_aqi?.[i];
    const pm25 = data.hourly?.pm2_5?.[i];
    const pm10 = data.hourly?.pm10?.[i];
    const no2 = data.hourly?.nitrogen_dioxide?.[i];
    const o3 = data.hourly?.ozone?.[i];

    if (typeof aqi === 'number' && Number.isFinite(aqi)) bucket.aqi.push(aqi);
    if (typeof pm25 === 'number' && Number.isFinite(pm25)) bucket.pm25.push(pm25);
    if (typeof pm10 === 'number' && Number.isFinite(pm10)) bucket.pm10.push(pm10);
    if (typeof no2 === 'number' && Number.isFinite(no2)) bucket.no2.push(no2);
    if (typeof o3 === 'number' && Number.isFinite(o3)) bucket.o3.push(o3);
  }

  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

  return Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, b]) => ({
      date,
      aqi: roundVal(avg(b.aqi), 0),
      pm25: roundVal(avg(b.pm25)),
      pm10: roundVal(avg(b.pm10)),
      no2: roundVal(avg(b.no2)),
      o3: roundVal(avg(b.o3)),
    }));
}

export async function getCityAnalytics(
  cityQuery: string,
  range: '7d' | '14d' | '30d',
  granularity: 'daily' | 'weekly' | 'monthly',
  compareCityQuery?: string
): Promise<AnalyticsResponse> {
  const days = range === '30d' ? 30 : range === '14d' ? 14 : 7;
  const primaryLoc = await resolveCityDynamically(cityQuery);
  const compareLoc =
    compareCityQuery && compareCityQuery.trim() && compareCityQuery.trim().toLowerCase() !== primaryLoc.city.toLowerCase()
      ? await resolveCityDynamically(compareCityQuery)
      : null;

  const [primaryDaily, compareDaily] = await Promise.all([
    fetchHistoricalSeries(primaryLoc.latitude, primaryLoc.longitude, days),
    compareLoc ? fetchHistoricalSeries(compareLoc.latitude, compareLoc.longitude, days) : Promise.resolve([]),
  ]);

  const compareMap = new Map(compareDaily.map((d) => [d.date, d]));

  // Weekly aggregation blocks
  const weeklyComparison: AnalyticsResponse['weeklyComparison'] = [];
  for (let i = 0; i < primaryDaily.length; i += 7) {
    const chunk = primaryDaily.slice(i, i + 7);
    const aqis = chunk.map((c) => c.aqi).filter((v): v is number => v !== null);
    const pm25s = chunk.map((c) => c.pm25).filter((v): v is number => v !== null);
    const pm10s = chunk.map((c) => c.pm10).filter((v): v is number => v !== null);
    if (aqis.length > 0) {
      weeklyComparison.push({
        period: `Week ${Math.floor(i / 7) + 1} (${chunk[0].date.slice(5)})`,
        avgAqi: Math.round(aqis.reduce((a, b) => a + b, 0) / aqis.length),
        maxAqi: Math.round(Math.max(...aqis)),
        avgPm25: Math.round((pm25s.reduce((a, b) => a + b, 0) / Math.max(1, pm25s.length)) * 10) / 10,
        avgPm10: Math.round((pm10s.reduce((a, b) => a + b, 0) / Math.max(1, pm10s.length)) * 10) / 10,
      });
    }
  }

  let series: AnalyticsPoint[] = [];

  if (granularity === 'daily') {
    series = primaryDaily.map((d) => {
      const cmp = compareMap.get(d.date);
      return {
        date: d.date,
        label: new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        }),
        aqi: d.aqi,
        pm25: d.pm25,
        pm10: d.pm10,
        no2: d.no2,
        o3: d.o3,
        compareAqi: cmp?.aqi ?? null,
        comparePm25: cmp?.pm25 ?? null,
      };
    });
  } else if (granularity === 'weekly') {
    for (let i = 0; i < primaryDaily.length; i += 7) {
      const chunk = primaryDaily.slice(i, i + 7);
      const cmpChunk = chunk.map((c) => compareMap.get(c.date)).filter((v): v is NonNullable<typeof v> => Boolean(v));
      const meanField = (arr: Array<number | null>) => {
        const nums = arr.filter((n): n is number => n !== null);
        return nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null;
      };
      series.push({
        date: chunk[0].date,
        label: `${chunk[0].date.slice(5)} – ${chunk[chunk.length - 1].date.slice(5)}`,
        aqi: roundVal(meanField(chunk.map((c) => c.aqi)), 0),
        pm25: meanField(chunk.map((c) => c.pm25)),
        pm10: meanField(chunk.map((c) => c.pm10)),
        no2: meanField(chunk.map((c) => c.no2)),
        o3: meanField(chunk.map((c) => c.o3)),
        compareAqi: roundVal(meanField(cmpChunk.map((c) => c.aqi)), 0),
        comparePm25: meanField(cmpChunk.map((c) => c.pm25)),
      });
    }
  } else {
    // Monthly aggregation
    const byMonth = new Map<string, typeof primaryDaily>();
    for (const d of primaryDaily) {
      const m = d.date.slice(0, 7);
      if (!byMonth.has(m)) byMonth.set(m, []);
      byMonth.get(m)!.push(d);
    }
    for (const [m, chunk] of byMonth.entries()) {
      const cmpChunk = chunk.map((c) => compareMap.get(c.date)).filter((v): v is NonNullable<typeof v> => Boolean(v));
      const meanField = (arr: Array<number | null>) => {
        const nums = arr.filter((n): n is number => n !== null);
        return nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null;
      };
      series.push({
        date: m,
        label: new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        }),
        aqi: roundVal(meanField(chunk.map((c) => c.aqi)), 0),
        pm25: meanField(chunk.map((c) => c.pm25)),
        pm10: meanField(chunk.map((c) => c.pm10)),
        no2: meanField(chunk.map((c) => c.no2)),
        o3: meanField(chunk.map((c) => c.o3)),
        compareAqi: roundVal(meanField(cmpChunk.map((c) => c.aqi)), 0),
        comparePm25: meanField(cmpChunk.map((c) => c.pm25)),
      });
    }
  }

  const validAqis = primaryDaily.map((d) => d.aqi).filter((v): v is number => v !== null);
  const avgAqi = validAqis.length ? Math.round(validAqis.reduce((a, b) => a + b, 0) / validAqis.length) : null;
  const peakAqi = validAqis.length ? Math.round(Math.max(...validAqis)) : null;
  const minAqi = validAqis.length ? Math.round(Math.min(...validAqis)) : null;
  const goodOrModerateDays = validAqis.filter((v) => v <= 100).length;

  return {
    city: primaryLoc.city,
    compareCity: compareLoc?.city ?? null,
    range,
    granularity,
    source: 'Open-Meteo CAMS Historical Feed',
    isDemo: false,
    series,
    weeklyComparison,
    summary: {
      avgAqi,
      peakAqi,
      minAqi,
      goodOrModerateDays,
      totalPeriods: primaryDaily.length,
    },
  };
}

function primaryCityFallback(city: string): string {
  return `${city} Central`;
}

const BENCHMARK_CITIES = ['Delhi', 'Mumbai', 'Lucknow', 'Noida', 'Bengaluru'] as const;

export async function getMultiCityComparison(): Promise<MultiCityComparisonResponse> {
  const results = await Promise.all(
    BENCHMARK_CITIES.map(async (cityName) => {
      const preset = PRESET_CITIES.find((c) => c.name === cityName);
      const [live, daily] = await Promise.all([
        getLiveCityAirQuality(cityName, preset?.latitude, preset?.longitude),
        preset
          ? fetchHistoricalSeries(preset.latitude, preset.longitude, 7).catch(() => [])
          : Promise.resolve([]),
      ]);
      return { live, daily };
    })
  );

  const cities: MultiCityComparisonItem[] = results.map(({ live }) => {
    const pm25Obj = live.pollutants.find((p) => p.key === 'pm25');
    const pm10Obj = live.pollutants.find((p) => p.key === 'pm10');
    return {
      city: live.city,
      aqi: live.aqi,
      category: live.category,
      categoryKey: live.categoryKey,
      dominantPollutant: live.dominantPollutant,
      pm25: pm25Obj?.value ?? null,
      pm10: pm10Obj?.value ?? null,
      pm25Change24h: pm25Obj?.change24h ?? null,
      temperatureC: live.weather.temperatureC,
      humidityPct: live.weather.humidityPct,
      windSpeedKmh: live.weather.windSpeedKmh,
      dataKind: live.dataKind,
      source: live.source,
      updatedAt: live.updatedAt,
    };
  });

  const ranked = [...cities]
    .filter((c): c is MultiCityComparisonItem & { aqi: number } => typeof c.aqi === 'number' && Number.isFinite(c.aqi))
    .sort((a, b) => a.aqi - b.aqi);

  const cleanestCity = ranked.length > 0 ? { city: ranked[0].city, aqi: Math.round(ranked[0].aqi) } : null;
  const mostPollutedCity =
    ranked.length > 0
      ? { city: ranked[ranked.length - 1].city, aqi: Math.round(ranked[ranked.length - 1].aqi) }
      : null;

  const dateMap = new Map<
    string,
    {
      date: string;
      label: string;
      Delhi?: number | null;
      Mumbai?: number | null;
      Lucknow?: number | null;
      Noida?: number | null;
      Bengaluru?: number | null;
    }
  >();

  for (const { live, daily } of results) {
    for (const pt of daily) {
      if (!dateMap.has(pt.date)) {
        dateMap.set(pt.date, {
          date: pt.date,
          label: new Date(`${pt.date}T00:00:00Z`).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            timeZone: 'UTC',
          }),
        });
      }
      const entry = dateMap.get(pt.date)!;
      if (
        live.city === 'Delhi' ||
        live.city === 'Mumbai' ||
        live.city === 'Lucknow' ||
        live.city === 'Noida' ||
        live.city === 'Bengaluru'
      ) {
        entry[live.city] = pt.aqi;
      }
    }
  }

  const trend7d = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  return {
    generatedAt: new Date().toISOString(),
    sourceNote:
      'All multi-city AQI, pollutant, and 7-day trend figures are modeled atmospheric estimates from Open-Meteo CAMS (~11–40 km grid) paired with Open-Meteo meteorology.',
    cleanestCity,
    mostPollutedCity,
    cities,
    trend7d,
  };
}

export async function evaluateCityAlerts(
  cityQuery: string,
  latParam?: number,
  lonParam?: number
): Promise<{ activeAlerts: AlertEvent[]; history: AlertEvent[] }> {
  const [liveData, prediction] = await Promise.all([
    getLiveCityAirQuality(cityQuery, latParam, lonParam),
    getCityPrediction(cityQuery, latParam, lonParam).catch(() => null),
  ]);

  const rules = getAlertRules();
  const dataSourceKind: AlertEvent['dataSourceKind'] =
    liveData.dataKind === 'station_observation' ? 'station_observation' : 'modeled_estimate';

  const activeAlerts: AlertEvent[] = [];

  if (liveData.aqi !== null) {
    for (const rule of rules) {
      if (rule.enabled && rule.city.toLowerCase() === liveData.city.toLowerCase() && liveData.aqi >= rule.threshold) {
        const msg = `${rule.label}: ${liveData.city} US AQI is ${Math.round(liveData.aqi)} (threshold ${rule.threshold}).`;
        const recorded = recordAlertEventIfNew({
          city: liveData.city,
          alertType: 'threshold_exceeded',
          severity: liveData.aqi >= 201 ? 'critical' : 'warning',
          message: msg,
          aqiValue: Math.round(liveData.aqi),
          thresholdValue: rule.threshold,
          dataSourceKind,
          cooldownMinutes: 120,
        });
        activeAlerts.push(
          recorded ?? {
            id: -rule.id,
            city: liveData.city,
            alertType: 'threshold_exceeded',
            severity: liveData.aqi >= 201 ? 'critical' : 'warning',
            message: msg,
            aqiValue: Math.round(liveData.aqi),
            thresholdValue: rule.threshold,
            dataSourceKind,
            acknowledged: false,
            createdAt: new Date().toISOString(),
          }
        );
      }
    }
  }

  // Worsening 24h PM2.5 or 6h modeled AQI surge alert
  const pm25Change = liveData.pollutants.find((p) => p.key === 'pm25')?.change24h ?? null;
  const recentAqis = liveData.hourlyTrend24h
    .slice(-7)
    .map((h) => h.aqi)
    .filter((v): v is number => v !== null);
  const sixHourDelta =
    recentAqis.length >= 4 ? Math.round(recentAqis[recentAqis.length - 1] - recentAqis[0]) : null;

  if ((pm25Change !== null && pm25Change >= 15) || (sixHourDelta !== null && sixHourDelta >= 25)) {
    const reasons: string[] = [];
    if (pm25Change !== null && pm25Change >= 15) reasons.push(`24h PM2.5 +${pm25Change} µg/m³`);
    if (sixHourDelta !== null && sixHourDelta >= 25) reasons.push(`6h AQI +${sixHourDelta} pts`);
    const msg = `Worsening pollution trend in ${liveData.city} (${reasons.join(', ')}).`;
    const recorded = recordAlertEventIfNew({
      city: liveData.city,
      alertType: 'worsening_trend',
      severity: (liveData.aqi ?? 0) >= 201 ? 'critical' : 'warning',
      message: msg,
      aqiValue: liveData.aqi !== null ? Math.round(liveData.aqi) : null,
      thresholdValue: null,
      dataSourceKind,
      cooldownMinutes: 180,
    });
    if (recorded) activeAlerts.push(recorded);
  }

  // Forecast escalation alert (when 24h Random Forest predicts >= +25 AQI rise)
  if (prediction?.available && liveData.aqi !== null) {
    const forecastAqis = prediction.points
      .filter((p) => p.isEstimate && p.predictedAqi !== null)
      .map((p) => p.predictedAqi!);
    if (forecastAqis.length > 0) {
      const peakPred = Math.max(...forecastAqis);
      const jump = Math.round(peakPred - liveData.aqi);
      if (jump >= 25 && peakPred >= 101) {
        const msg = `Random Forest projects ${liveData.city} rising from ${Math.round(liveData.aqi)} to ~${peakPred} AQI (+${jump} pts) within 24h.`;
        const recorded = recordAlertEventIfNew({
          city: liveData.city,
          alertType: 'forecast_escalation',
          severity: peakPred >= 201 ? 'critical' : 'warning',
          message: msg,
          aqiValue: peakPred,
          thresholdValue: Math.round(liveData.aqi),
          dataSourceKind: 'modeled_estimate',
          cooldownMinutes: 180,
        });
        if (recorded) activeAlerts.push(recorded);
      }
    }
  }

  return {
    activeAlerts,
    history: getAlertEvents(40),
  };
}
