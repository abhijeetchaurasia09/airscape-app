import { AlertCircle, ArrowUpRight, ChevronDown, Droplets, Gauge, Thermometer, Wind } from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { NavPage } from '../components/Layout';
import { MinimalAssistantDock } from '../components/MinimalAssistantDock';
import { PollutionMapView } from '../components/PollutionMapView';
import type {
  AnalyticsResponse,
  CitySearchResult,
  CurrentAqiResponse,
  PredictionResponse,
  StationReading,
} from '../types/aqi';
import { AQI_VISUALS, formatTimestamp, getAqiHexColor } from '../utils/aqiTheme';

interface DashboardPageProps {
  data: CurrentAqiResponse | null;
  prediction: PredictionResponse | null;
  loading: boolean;
  error: string | null;
  predLoading?: boolean;
  predError?: string | null;
  isDark: boolean;
  onRetry: () => void;
  onRetryPrediction?: () => void;
  onNavigate: (page: NavPage) => void;
  onQuickSelectCity: (city: CitySearchResult) => void;
}

const FEATURED_CITIES: CitySearchResult[] = [
  { name: 'Delhi', country: 'India', latitude: 28.6139, longitude: 77.209 },
  { name: 'Mumbai', country: 'India', latitude: 19.076, longitude: 72.8777 },
  { name: 'Lucknow', country: 'India', latitude: 26.8467, longitude: 80.9462 },
  { name: 'Noida', country: 'India', latitude: 28.5355, longitude: 77.391 },
  { name: 'Bengaluru', country: 'India', latitude: 12.9716, longitude: 77.5946 },
];

export function DashboardPage({
  data,
  prediction,
  loading,
  error,
  predLoading = false,
  predError = null,
  isDark,
  onRetry,
  onRetryPrediction,
  onNavigate,
  onQuickSelectCity,
}: DashboardPageProps) {
  const [selectedStation, setSelectedStation] = useState<StationReading | null>(null);
  const [chartTab, setChartTab] = useState<'trend24h' | 'particulates' | 'forecast' | 'compare'>('trend24h');
  const [comparisonData, setComparisonData] = useState<AnalyticsResponse | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [showAqiMethod, setShowAqiMethod] = useState(false);

  useEffect(() => {
    if (data?.nearbyStations?.length) {
      setSelectedStation(data.nearbyStations[0]);
    } else {
      setSelectedStation(null);
    }
  }, [data?.city, data?.nearbyStations]);

  const loadComparison = useCallback(async (cityName: string, signal?: { active: boolean }) => {
    setComparisonLoading(true);
    setComparisonError(null);
    const compareWith = cityName.toLowerCase() === 'bengaluru' ? 'Delhi' : 'Bengaluru';
    try {
      const res = await fetch(
        `/api/aqi/analytics?city=${encodeURIComponent(cityName)}&range=7d&granularity=daily&compareCity=${encodeURIComponent(compareWith)}`
      );
      const json = (await res.json()) as AnalyticsResponse & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Failed to load 7-day analytics comparison');
      }
      if (!signal || signal.active) {
        setComparisonData(json);
      }
    } catch (err) {
      if (!signal || signal.active) {
        setComparisonError((err as Error).message || 'Failed to load 7-day analytics comparison');
      }
    } finally {
      if (!signal || signal.active) {
        setComparisonLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!data?.city) return;
    const signal = { active: true };
    loadComparison(data.city, signal);
    return () => {
      signal.active = false;
    };
  }, [data?.city, loadComparison]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-72 animate-pulse rounded-2xl border border-[#E2DFF0] bg-white dark:border-[#303044] dark:bg-[#191927]" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-xl border border-[#E2DFF0] bg-white dark:border-[#303044] dark:bg-[#191927]"
            />
          ))}
        </div>
        <div className="h-96 animate-pulse rounded-2xl border border-[#E2DFF0] bg-white dark:border-[#303044] dark:bg-[#191927]" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-white p-6 text-red-900 dark:bg-[#191927] dark:text-red-200">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
          <div className="space-y-3">
            <h2 className="font-display text-base font-bold">Unable to Load Live Air Quality Data</h2>
            <p className="text-sm">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#7C3AED]"
            >
              Retry Connection
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const visuals = AQI_VISUALS[data.categoryKey];
  const aqiColorHex = getAqiHexColor(data.aqi);
  const scalePercent = Math.min(98, Math.max(2, ((data.aqi ?? 0) / 350) * 100));

  const formatLocalHour = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Asia/Kolkata',
    });

  const forecastChartData =
    prediction?.available && prediction.points.length > 0
      ? prediction.points.map((pt) => ({
          ...pt,
          label: formatLocalHour(pt.time),
          bandBase: pt.lowerBound,
          bandWidth:
            pt.upperBound !== null && pt.lowerBound !== null
              ? Math.max(0, pt.upperBound - pt.lowerBound)
              : null,
        }))
      : [];

  const forecastHorizonHours = forecastChartData.filter((p) => p.isEstimate).length || 24;

  const trend24hChartData = data.hourlyTrend24h.map((h) => ({
    ...h,
    label: formatLocalHour(h.time),
  }));

  const dataKindLabel =
    data.dataKind === 'station_observation'
      ? 'Live Sensor Observation'
      : data.dataKind === 'modeled_estimate'
        ? 'Modeled Atmospheric Estimate'
        : data.dataKind === 'cached_fallback'
          ? 'Cached Fallback (Stale)'
          : 'Data Unavailable';

  const sortedStations = [...data.nearbyStations].sort((a, b) => (a.aqi ?? 999) - (b.aqi ?? 999));

  const tooltipStyle = {
    backgroundColor: isDark ? '#191927' : '#181826',
    border: '1px solid #303044',
    borderRadius: '10px',
    color: '#F5F3FF',
    fontSize: '12px',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-8"
    >
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-white px-4 py-3 text-xs text-red-900 dark:bg-[#191927] dark:text-red-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="font-semibold text-[#8B5CF6] underline dark:text-[#A78BFA]"
          >
            Retry
          </button>
        </div>
      )}

      {/* 1. MAIN AQI HERO SECTION */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E2DFF0] bg-white p-6 shadow-[0_12px_32px_rgba(16,16,25,0.06)] dark:border-[#303044] dark:bg-[#191927] dark:shadow-[0_0_40px_rgba(139,92,246,0.08)] sm:p-8">
        <div
          className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-[#8B5CF6]/15 blur-3xl dark:bg-[#8B5CF6]/18"
          aria-hidden="true"
        />

        {/* Metadata Strip + Featured City Switcher */}
        <div className="relative flex flex-wrap items-center justify-between gap-4 border-b border-[#E2DFF0] pb-4 dark:border-[#303044]">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            <span className="font-semibold text-[#181826] dark:text-[#F5F3FF]">
              {data.city}
              {data.country ? `, ${data.country}` : ''}
            </span>
            <span aria-hidden="true">·</span>
            <span>{data.stationName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#7C3AED] dark:text-[#A78BFA]">{dataKindLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Updated {formatTimestamp(data.updatedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>{data.source}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F0EEF9] p-1 dark:bg-[#202033]">
            {FEATURED_CITIES.map((city) => {
              const active = data.city.toLowerCase() === city.name.toLowerCase();
              return (
                <button
                  key={city.name}
                  type="button"
                  onClick={() => onQuickSelectCity(city)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#8B5CF6] text-white shadow-[0_0_12px_rgba(139,92,246,0.35)]'
                      : 'text-[#5E5E75] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]'
                  }`}
                >
                  {city.name}
                </button>
              );
            })}
          </div>
        </div>

        {(data.staleWarning || data.isDemo || data.demoReason) && (
          <div className="relative mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <strong>{data.dataKind === 'unavailable' ? 'Feed Unavailable:' : 'Stale / Fallback Notice:'}</strong>{' '}
            {data.staleWarning || data.demoReason}
          </div>
        )}

        {/* Hero Readout + Live Meteorology */}
        <div className="relative mt-7 grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-6 lg:col-span-8">
            <div className="flex flex-wrap items-center gap-6">
              <div
                className="font-mono text-7xl font-bold leading-none tracking-tighter tabular-nums sm:text-[90px]"
                style={{
                  color: aqiColorHex,
                  textShadow: '0 0 32px rgba(139, 92, 246, 0.28)',
                }}
              >
                {data.aqi !== null ? Math.round(data.aqi) : 'N/A'}
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
                  {data.dataKind === 'station_observation'
                    ? 'US Air Quality Index'
                    : 'Modeled US Air Quality Index (CAMS)'}{' '}
                  · Tier {visuals.rangeLabel}
                </div>
                <h1 className="font-display text-3xl font-bold text-[#181826] dark:text-[#F5F3FF] sm:text-4xl">
                  {data.category}
                </h1>
                <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                  Primary Driver:{' '}
                  <span className="font-semibold text-[#181826] dark:text-[#F5F3FF]">
                    {data.dominantPollutant}
                  </span>
                  {data.aqiBasis?.dominantSubIndex !== null && data.aqiBasis?.dominantSubIndex !== undefined && (
                    <span className="ml-1.5 font-mono text-[#7C3AED] dark:text-[#A78BFA]">
                      ({data.dataKind === 'station_observation' ? 'EPA Sub-index' : 'Modeled EPA Sub-index'}:{' '}
                      {data.aqiBasis.dominantSubIndex})
                    </span>
                  )}
                </div>
                {(data.aqiBasis?.nowCastPm25 !== null || data.aqiBasis?.rolling24hPm25 !== null) && (
                  <div className="font-mono text-[11px] text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                    {data.aqiBasis.nowCastPm25 !== null && (
                      <span>12h EPA NowCast PM2.5: {data.aqiBasis.nowCastPm25} µg/m³</span>
                    )}
                    {data.aqiBasis.nowCastPm25 !== null && data.aqiBasis.rolling24hPm25 !== null && (
                      <span aria-hidden="true"> · </span>
                    )}
                    {data.aqiBasis.rolling24hPm25 !== null && (
                      <span>24h Rolling PM2.5: {data.aqiBasis.rolling24hPm25} µg/m³</span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Horizontal AQI Color Scale */}
            <div className="max-w-2xl space-y-2">
              <div className="relative h-2.5 w-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-500 via-55% to-rose-600">
                <div
                  className="absolute top-1/2 h-4.5 w-4.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#8B5CF6] shadow-[0_0_12px_rgba(139,92,246,0.9)] transition-all duration-300"
                  style={{ left: `${scalePercent}%` }}
                  aria-hidden="true"
                />
              </div>
              <div className="flex justify-between font-mono text-[11px] text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                <span>0 Good</span>
                <span>50</span>
                <span>100 Moderate</span>
                <span>150 Sensitive</span>
                <span>200 Unhealthy</span>
                <span>300+</span>
              </div>
            </div>

            <p className="max-w-2xl text-[15px] leading-relaxed text-[#181826] dark:text-[#F5F3FF]/90">
              {data.analysis.summary}
            </p>
            <div className="max-w-2xl space-y-2.5">
              <p className="text-[11px] leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
                {data.aqiMethodNote}
              </p>
              <button
                type="button"
                onClick={() => setShowAqiMethod((prev) => !prev)}
                aria-expanded={showAqiMethod}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C3AED] transition-colors hover:underline dark:text-[#A78BFA]"
              >
                <span>How is AQI calculated?</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${showAqiMethod ? 'rotate-180' : ''}`}
                />
              </button>

              {showAqiMethod && (
                <div className="space-y-3 rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 text-xs text-[#5E5E75] dark:border-[#303044] dark:bg-[#202033] dark:text-[#A1A1B5]">
                  <p className="leading-relaxed">
                    <strong className="text-[#181826] dark:text-[#F5F3FF]">Modeled Estimate Disclosure:</strong>{' '}
                    {data.dataKind === 'station_observation'
                      ? 'Headline US AQI comes from a WAQI physical station feed, while hourly pollutant details use Open-Meteo CAMS atmospheric model outputs.'
                      : 'All calculated AQI values and sub-indices shown here are modeled estimates derived from Open-Meteo CAMS (~11–40 km atmospheric grid), not physical US EPA monitoring stations.'}
                  </p>
                  <p className="leading-relaxed">
                    <strong className="text-[#181826] dark:text-[#F5F3FF]">12h NowCast vs. 24h Rolling Mean:</strong>{' '}
                    PM2.5 and PM10 sub-indices use the 12-hour EPA NowCast weighted average (requires ≥2 of the 3 most recent hours; weight factor{' '}
                    <span className="font-mono">w* = max(0.5, 1 − (Cmax − Cmin)/Cmax)</span>), while the{' '}
                    <span className="font-mono text-[#181826] dark:text-[#F5F3FF]">
                      24h Rolling PM2.5 ({data.aqiBasis?.rolling24hPm25 ?? 'N/A'} µg/m³)
                    </span>{' '}
                    is computed independently as a 24-hour arithmetic mean (requiring ≥18 valid hours).
                  </p>
                  <p className="leading-relaxed">
                    <strong className="text-[#181826] dark:text-[#F5F3FF]">Highest Sub-Index &amp; Truncation:</strong>{' '}
                    Overall US AQI equals <span className="font-mono">max(sub-index)</span> across all available pollutants using EPA 2024 breakpoints and official truncation rules (PM2.5 to 0.1 µg/m³, PM10 to 1 µg/m³, O₃ to 0.001 ppm, CO to 0.1 ppm, NO₂/SO₂ to 1 ppb at 25°C, 1 atm):
                  </p>
                  <div className="grid gap-1.5 font-mono text-[11px] sm:grid-cols-2">
                    {data.pollutants.map((p) => (
                      <div
                        key={p.key}
                        className="flex items-center justify-between rounded-lg border border-[#E2DFF0]/80 bg-white/70 px-2.5 py-1.5 dark:border-[#303044] dark:bg-[#191927]"
                      >
                        <span className="text-[#181826] dark:text-[#F5F3FF]">
                          {p.label} ({p.epaAveragingWindow ?? '—'})
                        </span>
                        <span className="tabular-nums text-[#7C3AED] dark:text-[#A78BFA]">
                          {p.epaBasisValue !== null ? `${p.epaBasisValue} ${p.epaBasisUnit}` : 'N/A'} → Sub{' '}
                          {p.epaSubIndex ?? '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Meteorological Context Panel */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 dark:border-[#303044] dark:bg-[#202033] lg:col-span-4">
            <div className="space-y-1 p-2">
              <div className="flex items-center gap-1.5 text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">
                <Thermometer className="h-3.5 w-3.5 text-[#8B5CF6] dark:text-[#A78BFA]" />
                <span>Temperature</span>
              </div>
              <div className="font-mono text-lg font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                {data.weather.temperatureC !== null ? `${data.weather.temperatureC} °C` : 'N/A'}
              </div>
            </div>

            <div className="space-y-1 p-2">
              <div className="flex items-center gap-1.5 text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">
                <Droplets className="h-3.5 w-3.5 text-[#8B5CF6] dark:text-[#A78BFA]" />
                <span>Humidity</span>
              </div>
              <div className="font-mono text-lg font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                {data.weather.humidityPct !== null ? `${data.weather.humidityPct}%` : 'N/A'}
              </div>
            </div>

            <div className="space-y-1 p-2">
              <div className="flex items-center gap-1.5 text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">
                <Wind className="h-3.5 w-3.5 text-[#8B5CF6] dark:text-[#A78BFA]" />
                <span>Wind Speed</span>
              </div>
              <div className="font-mono text-lg font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                {data.weather.windSpeedKmh !== null ? `${data.weather.windSpeedKmh} km/h` : 'N/A'}
              </div>
            </div>

            <div className="space-y-1 p-2">
              <div className="flex items-center gap-1.5 text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">
                <Gauge className="h-3.5 w-3.5 text-[#8B5CF6] dark:text-[#A78BFA]" />
                <span>Pressure</span>
              </div>
              <div className="font-mono text-lg font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                {data.weather.pressureHpa !== null ? `${data.weather.pressureHpa} hPa` : 'N/A'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. POLLUTANT ANALYTICS (6 COMPACT PANELS) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
            Pollutant Breakdown
          </h2>
          <span className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            Latest hourly concentrations (µg/m³) vs. WHO reference thresholds &amp; 24h directional change
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {data.pollutants.map((p) => {
            const pct =
              p.value !== null ? Math.min(100, Math.max(6, (p.value / (p.whoGuideline * 2.5)) * 100)) : 0;

            const statusColor =
              p.status === 'Low'
                ? 'text-emerald-600 dark:text-emerald-400'
                : p.status === 'Moderate'
                  ? 'text-[#7C3AED] dark:text-[#A78BFA]'
                  : p.status === 'Elevated'
                    ? 'text-amber-600 dark:text-amber-400'
                    : p.status === 'High'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-[#5E5E75] dark:text-[#A1A1B5]';

            const fullSeries = data.hourlyTrend24h
              .map((h) => h[p.key])
              .filter((v): v is number => v !== null && Number.isFinite(v));

            const sparkValues = data.hourlyTrend24h
              .map((h) => h[p.key])
              .filter((v): v is number => v !== null && Number.isFinite(v))
              .slice(-10);

            const diff24h = p.change24h;

            return (
              <div
                key={p.key}
                className="flex flex-col justify-between rounded-xl border border-[#E2DFF0] bg-white p-4 transition-colors hover:border-[#8B5CF6]/60 dark:border-[#303044] dark:bg-[#191927]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-[#181826] dark:text-[#F5F3FF]">
                      {p.label}
                    </span>
                    <span className={`text-[11px] font-semibold ${statusColor}`}>{p.status}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">
                    {p.name}
                  </div>
                </div>

                <div className="my-4 space-y-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-2xl font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                      {p.value !== null ? p.value : 'N/A'}
                    </span>
                    {p.value !== null && (
                      <span className="text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">{p.unit}</span>
                    )}
                  </div>

                  {sparkValues.length > 2 && (
                    <div className="flex h-5 items-end gap-[2px]" aria-hidden="true">
                      {sparkValues.map((val, idx) => {
                        const max = Math.max(...sparkValues, 1);
                        const hPct = Math.max(18, Math.round((val / max) * 100));
                        return (
                          <span
                            key={idx}
                            className="flex-1 rounded-t-[2px] bg-[#8B5CF6]/45 dark:bg-[#A78BFA]/45"
                            style={{ height: `${hPct}%` }}
                          />
                        );
                      })}
                    </div>
                  )}

                  {diff24h !== null ? (
                    <div className="font-mono text-[10px] text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                      {diff24h > 0
                        ? `↑ Increasing (+${diff24h} ${p.unit} vs ${p.change24hHours ?? 24}h)`
                        : diff24h < 0
                          ? `↓ Decreasing (${Math.abs(diff24h)} ${p.unit} vs ${p.change24hHours ?? 24}h)`
                          : `Steady vs ${p.change24hHours ?? 24}h ago`}
                    </div>
                  ) : (
                    <div className="text-[10px] text-[#5E5E75] dark:text-[#A1A1B5]">
                      24h comparison unavailable
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F0EEF9] dark:bg-[#202033]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#A78BFA]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                    <span>
                      WHO {p.whoPeriod === '8-hour mean' ? '8h' : '24h'}: {p.whoGuideline} {p.unit}
                    </span>
                    {p.epaSubIndex !== null && <span>EPA: {p.epaSubIndex}</span>}
                  </div>
                  {p.epaBasisValue !== null && (
                    <div className="truncate font-mono text-[10px] text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                      {p.epaAveragingWindow}: {p.epaBasisValue} {p.epaBasisUnit}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. INTERACTIVE POLLUTION MAP */}
      <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
              {data.dataKind === 'station_observation'
                ? `${data.city} Pollution Monitoring Map`
                : `${data.city} Modeled Pollution Map`}
            </h2>
            <p className="mt-0.5 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
              {data.gridResolution} · Click any marker to inspect details
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
          >
            <span>Open Full Map View</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <PollutionMapView
              centerLat={data.latitude}
              centerLon={data.longitude}
              stations={data.nearbyStations}
              selectedStationId={selectedStation?.id ?? null}
              onSelectStation={setSelectedStation}
              isDark={isDark}
              heightClass="h-[340px] sm:h-[440px]"
            />
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-5 dark:border-[#303044] dark:bg-[#202033] lg:col-span-4">
            {selectedStation ? (
              <div className="space-y-3 border-b border-[#E2DFF0] pb-4 dark:border-[#303044]">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7C3AED] dark:text-[#A78BFA]">
                      {selectedStation.observationLabel}
                    </div>
                    <h3 className="mt-0.5 font-display text-base font-bold text-[#181826] dark:text-[#F5F3FF]">
                      {selectedStation.name}
                    </h3>
                  </div>
                  <div
                    className="font-mono text-2xl font-bold tabular-nums"
                    style={{ color: getAqiHexColor(selectedStation.aqi) }}
                  >
                    {selectedStation.aqi !== null ? Math.round(selectedStation.aqi) : 'N/A'}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3 font-mono text-xs tabular-nums">
                  <div>
                    <span className="block text-[10px] text-[#5E5E75] dark:text-[#A1A1B5]">PM2.5</span>
                    <span className="font-semibold text-[#181826] dark:text-[#F5F3FF]">
                      {selectedStation.pm25 !== null ? `${selectedStation.pm25} µg/m³` : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#5E5E75] dark:text-[#A1A1B5]">PM10</span>
                    <span className="font-semibold text-[#181826] dark:text-[#F5F3FF]">
                      {selectedStation.pm10 !== null ? `${selectedStation.pm10} µg/m³` : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#5E5E75] dark:text-[#A1A1B5]">NO₂</span>
                    <span className="font-semibold text-[#181826] dark:text-[#F5F3FF]">
                      {selectedStation.no2 !== null ? `${selectedStation.no2} µg/m³` : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="border-b border-[#E2DFF0] pb-4 text-xs text-[#5E5E75] dark:border-[#303044] dark:text-[#A1A1B5]">
                Individual station data is currently unavailable.
              </div>
            )}

            <div className="mt-4 flex-1 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5E5E75] dark:text-[#A1A1B5]">
                {sortedStations[0]?.observationType === 'station_observation'
                  ? 'Monitoring Stations (Cleanest First)'
                  : 'Modeled Grid Points (Cleanest First)'}
              </div>
              <p className="text-[11px] leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
                {data.stationDisclosure}
              </p>
              <div className="divide-y divide-[#E2DFF0] dark:divide-[#303044]">
                {sortedStations.length === 0 ? (
                  <p className="py-4 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                    No individual station readings available.
                  </p>
                ) : (
                  sortedStations.map((st) => {
                    const active = selectedStation?.id === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSelectedStation(st)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors ${
                          active
                            ? 'bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#F5F3FF]'
                            : 'hover:bg-white/70 dark:hover:bg-[#191927]'
                        }`}
                      >
                        <span className="truncate text-xs font-medium">{st.name}</span>
                        <span
                          className="ml-2 shrink-0 font-mono text-xs font-bold tabular-nums"
                          style={{ color: getAqiHexColor(st.aqi) }}
                        >
                          {st.aqi !== null ? Math.round(st.aqi) : 'N/A'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. AQI ANALYTICS & PREDICTION CHARTS */}
      <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
              {chartTab === 'trend24h'
                ? '24-Hour AQI Trend'
                : chartTab === 'particulates'
                  ? 'PM2.5 & PM10 Historical Trend (µg/m³)'
                  : chartTab === 'forecast'
                    ? `${forecastHorizonHours}-Hour Statistical Random Forest Forecast`
                    : `City-to-City Pollution Comparison — ${data.city} vs. ${comparisonData?.compareCity ?? 'Bengaluru'}`}
            </h2>
            <p className="mt-0.5 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
              {chartTab === 'trend24h'
                ? 'Hourly historical modeled US AQI over the past 24 hours in IST (Open-Meteo CAMS)'
                : chartTab === 'particulates'
                  ? '7-day daily average modeled PM2.5 and PM10 particulate concentrations'
                  : chartTab === 'forecast'
                    ? `Solid violet line: historical modeled US AQI · Dashed amber line: statistical Random Forest forecast${
                        prediction?.confidenceAvailable ? ' (90% interval)' : ''
                      } in IST`
                    : '7-day daily mean modeled US AQI benchmark across cities'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F0EEF9] p-1 dark:bg-[#202033]">
              {(
                [
                  { id: 'trend24h', label: '24h AQI' },
                  { id: 'particulates', label: 'PM2.5 / PM10' },
                  { id: 'forecast', label: `${forecastHorizonHours}h Forecast` },
                  { id: 'compare', label: 'City Compare' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChartTab(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    chartTab === tab.id
                      ? 'bg-[#8B5CF6] text-white shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                      : 'text-[#5E5E75] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onNavigate(chartTab === 'forecast' ? 'prediction' : 'analytics')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
            >
              <span>Full {chartTab === 'forecast' ? 'Prediction' : 'Analytics'}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {chartTab === 'forecast' && prediction?.available && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] px-3.5 py-2.5 text-[11px] text-[#5E5E75] dark:border-[#303044] dark:bg-[#202033] dark:text-[#A1A1B5]">
            <span>
              <strong className="text-[#181826] dark:text-[#F5F3FF]">{prediction.modelName}</strong>
              {prediction.validationLabel ? ` · ${prediction.validationLabel}` : ''}
            </span>
            <span>{prediction.uncertaintyNote || prediction.summaryNote}</span>
          </div>
        )}

        {chartTab === 'forecast' && predError && prediction && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-700 dark:text-red-300">
            <span>{predError}</span>
            {onRetryPrediction && (
              <button type="button" onClick={onRetryPrediction} className="font-semibold underline">
                Retry
              </button>
            )}
          </div>
        )}

        {(chartTab === 'particulates' || chartTab === 'compare') && comparisonError && comparisonData && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-700 dark:text-red-300">
            <span>{comparisonError}</span>
            <button
              type="button"
              onClick={() => loadComparison(data.city)}
              className="font-semibold underline"
            >
              Retry
            </button>
          </div>
        )}

        <div className="mt-6 h-[320px] w-full">
          {chartTab === 'forecast' && predLoading && !prediction ? (
            <div className="h-full animate-pulse rounded-xl bg-[#F0EEF9] dark:bg-[#202033]" />
          ) : chartTab === 'forecast' && predError && !prediction ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-red-500/30 bg-red-500/5 p-6 text-center text-xs text-red-700 dark:text-red-300">
              <span>{predError}</span>
              {onRetryPrediction && (
                <button
                  type="button"
                  onClick={onRetryPrediction}
                  className="rounded-lg bg-[#8B5CF6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7C3AED]"
                >
                  Retry Forecast
                </button>
              )}
            </div>
          ) : chartTab === 'forecast' && forecastChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={forecastChartData} margin={{ top: 10, right: 16, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={5} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {prediction?.confidenceAvailable && (
                  <>
                    <Area
                      type="monotone"
                      dataKey="bandBase"
                      stackId="conf"
                      stroke="none"
                      fill="transparent"
                      legendType="none"
                      name="Lower"
                    />
                    <Area
                      type="monotone"
                      dataKey="bandWidth"
                      stackId="conf"
                      stroke="none"
                      fill="#8B5CF6"
                      fillOpacity={0.18}
                      name="90% Confidence Band"
                    />
                  </>
                )}
                <Line
                  type="monotone"
                  dataKey="observedAqi"
                  name="Modeled US AQI (Historical)"
                  stroke="#A78BFA"
                  strokeWidth={2.5}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="predictedAqi"
                  name="Predicted US AQI (Estimate)"
                  stroke="#F59E0B"
                  strokeWidth={2.2}
                  strokeDasharray="5 4"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (chartTab === 'particulates' || chartTab === 'compare') && comparisonLoading && !comparisonData ? (
            <div className="h-full animate-pulse rounded-xl bg-[#F0EEF9] dark:bg-[#202033]" />
          ) : (chartTab === 'particulates' || chartTab === 'compare') && comparisonError && !comparisonData ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-red-500/30 bg-red-500/5 p-6 text-center text-xs text-red-700 dark:text-red-300">
              <span>{comparisonError}</span>
              <button
                type="button"
                onClick={() => loadComparison(data.city)}
                className="rounded-lg bg-[#8B5CF6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7C3AED]"
              >
                Retry Comparison
              </button>
            </div>
          ) : chartTab === 'particulates' && comparisonData?.series?.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={comparisonData.series} margin={{ top: 10, right: 16, left: -14, bottom: 0 }}>
                <defs>
                  <linearGradient id="pm25Violet" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="pm10Soft" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A78BFA" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#A78BFA" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="pm10"
                  name="PM10 (µg/m³)"
                  stroke="#A78BFA"
                  strokeWidth={2}
                  fill="url(#pm10Soft)"
                />
                <Area
                  type="monotone"
                  dataKey="pm25"
                  name="PM2.5 (µg/m³)"
                  stroke="#8B5CF6"
                  strokeWidth={2.5}
                  fill="url(#pm25Violet)"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : chartTab === 'compare' && comparisonData?.series?.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={comparisonData.series} margin={{ top: 10, right: 16, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="aqi"
                  name={`${comparisonData.city} US AQI`}
                  stroke="#8B5CF6"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#8B5CF6' }}
                />
                {comparisonData.compareCity && (
                  <Line
                    type="monotone"
                    dataKey="compareAqi"
                    name={`${comparisonData.compareCity} US AQI`}
                    stroke="#2DD4BF"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={{ r: 2.5, fill: '#2DD4BF' }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          ) : trend24hChartData.length > 0 && chartTab === 'trend24h' ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend24hChartData} margin={{ top: 10, right: 16, left: -14, bottom: 0 }}>
                <defs>
                  <linearGradient id="aqiVioletWash" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={3} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="aqi"
                  name="Modeled US AQI (Historical 24h)"
                  stroke="#8B5CF6"
                  strokeWidth={2.5}
                  fill="url(#aqiVioletWash)"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
              {prediction?.reason || 'Historical series temporarily unavailable.'}
            </div>
          )}
        </div>
      </section>

      {/* 5. AIR QUALITY INSIGHTS (EDITORIAL + WEATHER + RECOMMENDATIONS) */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
              Atmospheric Analysis
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181826] dark:text-[#F5F3FF]">
              Pollution Drivers &amp; Weather Context
            </h2>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5E5E75] dark:text-[#A1A1B5]">
              {data.dataKind === 'station_observation' ? 'Measured Station Evidence' : 'Modeled Atmospheric Evidence'}
            </h3>
            <ul className="space-y-2 text-sm leading-relaxed text-[#181826] dark:text-[#F5F3FF]/90">
              {data.analysis.measuredFacts.map((fact, idx) => (
                <li key={idx} className="flex gap-3">
                  <span className="font-mono text-xs text-[#8B5CF6] dark:text-[#A78BFA]">0{idx + 1}</span>
                  <span>{fact}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2.5 border-t border-[#E2DFF0] pt-4 dark:border-[#303044]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5E5E75] dark:text-[#A1A1B5]">
              Weather &amp; Contributing Factors
            </h3>
            <ul className="space-y-2 text-sm leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
              {data.analysis.possibleFactors.map((factor, idx) => (
                <li key={idx}>— {factor}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="space-y-5 rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
              Health &amp; Activity Guidance
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181826] dark:text-[#F5F3FF]">
              Outdoor &amp; Protection Recommendations
            </h2>
            <p className="mt-1.5 text-sm text-[#5E5E75] dark:text-[#A1A1B5]">
              {data.analysis.healthEffects[0]}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-xs font-bold text-[#7C3AED] dark:text-[#A78BFA]">Outdoor Activity</div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#181826] dark:text-[#F5F3FF]">
                {data.analysis.recommendations.outdoorActivity}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-xs font-bold text-[#7C3AED] dark:text-[#A78BFA]">Jogging &amp; Exercise</div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#181826] dark:text-[#F5F3FF]">
                {data.analysis.recommendations.exerciseGuidance}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-xs font-bold text-[#7C3AED] dark:text-[#A78BFA]">Walking</div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#181826] dark:text-[#F5F3FF]">
                {data.analysis.recommendations.walkingAdvice}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-xs font-bold text-[#7C3AED] dark:text-[#A78BFA]">Cycling</div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#181826] dark:text-[#F5F3FF]">
                {data.analysis.recommendations.cyclingAdvice}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-xs font-bold text-[#7C3AED] dark:text-[#A78BFA]">Mask Protection</div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#181826] dark:text-[#F5F3FF]">
                {data.analysis.recommendations.maskAdvice}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-xs font-bold text-[#7C3AED] dark:text-[#A78BFA]">Indoor Ventilation</div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#181826] dark:text-[#F5F3FF]">
                {data.analysis.recommendations.ventilationAdvice}
              </p>
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
            {data.analysis.recommendations.disclaimer}
          </p>
        </div>
      </section>

      {/* 6. QUICK AI ASSISTANT DOCK */}
      <MinimalAssistantDock
        liveData={data}
        prediction={prediction}
        onOpenFullAssistant={() => onNavigate('assistant')}
      />
    </motion.div>
  );
}
