import { motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsResponse, MultiCityComparisonResponse } from '../types/aqi';
import { getAqiHexColor } from '../utils/aqiTheme';

interface AnalyticsPageProps {
  selectedCity: string;
}

const COMPARE_OPTIONS = ['', 'Delhi', 'Mumbai', 'Lucknow', 'Noida', 'Bengaluru', 'London', 'Tokyo'];

export function AnalyticsPage({ selectedCity }: AnalyticsPageProps) {
  const [range, setRange] = useState<'7d' | '14d' | '30d'>('14d');
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [compareCity, setCompareCity] = useState<string>(
    selectedCity.toLowerCase() === 'bengaluru' ? 'Delhi' : 'Bengaluru'
  );
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [multiCity, setMultiCity] = useState<MultiCityComparisonResponse | null>(null);
  const [multiCityLoading, setMultiCityLoading] = useState(true);
  const [multiCityError, setMultiCityError] = useState<string | null>(null);

  useEffect(() => {
    if (compareCity && compareCity.toLowerCase() === selectedCity.toLowerCase()) {
      setCompareCity(selectedCity.toLowerCase() === 'bengaluru' ? 'Delhi' : 'Bengaluru');
    }
  }, [selectedCity, compareCity]);

  const loadAnalytics = useCallback(
    async (signal?: { active: boolean }) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          city: selectedCity,
          range,
          granularity,
        });
        if (compareCity && compareCity.toLowerCase() !== selectedCity.toLowerCase()) {
          params.set('compareCity', compareCity);
        }
        const res = await fetch(`/api/aqi/analytics?${params.toString()}`);
        const json = (await res.json()) as AnalyticsResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || 'Failed to load analytics');
        if (!signal || signal.active) setAnalytics(json);
      } catch (err) {
        if (!signal || signal.active) setError((err as Error).message);
      } finally {
        if (!signal || signal.active) setLoading(false);
      }
    },
    [selectedCity, range, granularity, compareCity]
  );

  useEffect(() => {
    const signal = { active: true };
    loadAnalytics(signal);
    return () => {
      signal.active = false;
    };
  }, [loadAnalytics]);

  const loadBenchmark = useCallback(async (signal?: { active: boolean }) => {
    setMultiCityLoading(true);
    setMultiCityError(null);
    try {
      const res = await fetch('/api/aqi/compare');
      const json = (await res.json()) as MultiCityComparisonResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to load 5-city regional benchmark');
      if (!signal || signal.active) setMultiCity(json);
    } catch (err) {
      if (!signal || signal.active) setMultiCityError((err as Error).message);
    } finally {
      if (!signal || signal.active) setMultiCityLoading(false);
    }
  }, []);

  useEffect(() => {
    const signal = { active: true };
    loadBenchmark(signal);
    return () => {
      signal.active = false;
    };
  }, [loadBenchmark]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-8"
    >
      {/* Header + Segmented Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
            Historical Trends &amp; City Benchmarks
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#181826] dark:text-[#F5F3FF] sm:text-3xl">
            {selectedCity} Air Quality Analytics
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-xl border border-[#E2DFF0] bg-white p-1 text-xs dark:border-[#303044] dark:bg-[#191927]">
            {(['7d', '14d', '30d'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-colors whitespace-nowrap ${
                  range === r
                    ? 'bg-[#8B5CF6] text-white shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                    : 'text-[#5E5E75] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]'
                }`}
              >
                {r === '7d' ? '7 Days' : r === '14d' ? '14 Days' : '30 Days'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-[#E2DFF0] bg-white p-1 text-xs dark:border-[#303044] dark:bg-[#191927]">
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={`rounded-lg px-3 py-1.5 font-semibold capitalize transition-colors whitespace-nowrap ${
                  granularity === g
                    ? 'bg-[#8B5CF6] text-white shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                    : 'text-[#5E5E75] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]'
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          <select
            value={compareCity}
            onChange={(e) => setCompareCity(e.target.value)}
            aria-label="Select comparison city"
            className="h-9 rounded-xl border border-[#E2DFF0] bg-white px-3 text-xs font-semibold text-[#181826] focus:border-[#8B5CF6] focus:outline-none dark:border-[#303044] dark:bg-[#191927] dark:text-[#F5F3FF]"
          >
            <option value="">No comparison</option>
            {COMPARE_OPTIONS.filter((c) => c && c.toLowerCase() !== selectedCity.toLowerCase()).map((c) => (
              <option key={c} value={c}>
                vs. {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => loadAnalytics()}
            className="text-xs font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !analytics ? (
        <div className="space-y-6">
          <div className="h-24 animate-pulse rounded-2xl bg-white dark:bg-[#191927]" />
          <div className="h-80 animate-pulse rounded-2xl bg-white dark:bg-[#191927]" />
        </div>
      ) : analytics ? (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]">
              <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">Mean Period AQI</div>
              <div className="mt-2 font-mono text-3xl font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                {analytics.summary.avgAqi ?? '—'}
              </div>
            </div>
            <div className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]">
              <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">Peak Period AQI</div>
              <div className="mt-2 font-mono text-3xl font-bold text-[#F97316] tabular-nums">
                {analytics.summary.peakAqi ?? '—'}
              </div>
            </div>
            <div className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]">
              <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">Cleanest Period AQI</div>
              <div className="mt-2 font-mono text-3xl font-bold text-[#10B981] tabular-nums">
                {analytics.summary.minAqi ?? '—'}
              </div>
            </div>
            <div className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]">
              <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">Good / Moderate Periods</div>
              <div className="mt-2 font-mono text-3xl font-bold text-[#8B5CF6] tabular-nums dark:text-[#A78BFA]">
                {analytics.summary.goodOrModerateDays}{' '}
                <span className="text-sm font-normal text-[#5E5E75] dark:text-[#A1A1B5]">
                  / {analytics.summary.totalPeriods}
                </span>
              </div>
            </div>
          </div>

          {/* Wide AQI Trend & City Comparison Line Chart */}
          <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
            <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
              Historical Modeled US AQI Trend ({granularity.charAt(0).toUpperCase() + granularity.slice(1)})
              {analytics.compareCity ? ` — ${analytics.city} vs. ${analytics.compareCity}` : ''}
            </h2>
            <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
              Source: {analytics.source} · Dashed amber line marks Moderate threshold (AQI 100)
            </p>
            <div className="mt-5 h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.series} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#191927',
                      border: '1px solid #303044',
                      borderRadius: '10px',
                      color: '#F5F3FF',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <ReferenceLine y={100} stroke="#F59E0B" strokeDasharray="4 4" />
                  <Line
                    type="monotone"
                    dataKey="aqi"
                    name={`${analytics.city} Modeled US AQI`}
                    stroke="#8B5CF6"
                    strokeWidth={2.5}
                    dot={{ r: 2.5, fill: '#8B5CF6' }}
                  />
                  {analytics.compareCity && (
                    <Line
                      type="monotone"
                      dataKey="compareAqi"
                      name={`${analytics.compareCity} Modeled US AQI`}
                      stroke="#2DD4BF"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      dot={{ r: 2, fill: '#2DD4BF' }}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Split PM2.5 & PM10 + Weekly Comparison */}
          <section className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
              <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
                PM2.5 &amp; PM10 Particulate Trends (µg/m³)
              </h2>
              <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                Fine and coarse particulate matter vs. WHO 24-hour PM2.5 guideline (15 µg/m³)
              </p>
              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.series} margin={{ top: 10, right: 10, left: -12, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#191927',
                        border: '1px solid #303044',
                        borderRadius: '10px',
                        color: '#F5F3FF',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <ReferenceLine y={15} stroke="#A78BFA" strokeDasharray="3 3" />
                    <Area
                      type="monotone"
                      dataKey="pm10"
                      name="PM10 (µg/m³)"
                      stroke="#A78BFA"
                      fill="#A78BFA"
                      fillOpacity={0.18}
                    />
                    <Area
                      type="monotone"
                      dataKey="pm25"
                      name="PM2.5 (µg/m³)"
                      stroke="#8B5CF6"
                      fill="#8B5CF6"
                      fillOpacity={0.28}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
              <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
                Weekly Pollution Comparison
              </h2>
              <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                Weekly mean vs. peak AQI across the selected time window
              </p>
              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.weeklyComparison} margin={{ top: 10, right: 10, left: -12, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#191927',
                        border: '1px solid #303044',
                        borderRadius: '10px',
                        color: '#F5F3FF',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="avgAqi" name="Mean Weekly AQI" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="maxAqi" name="Peak Weekly AQI" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>
        </>
      ) : null}

      {/* 5-City Regional Benchmark: Delhi, Mumbai, Lucknow, Noida, Bengaluru */}
      <section className="space-y-6 rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
              Multi-City Regional Benchmark
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#181826] dark:text-[#F5F3FF]">
              Delhi · Mumbai · Lucknow · Noida · Bengaluru
            </h2>
            <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
              {multiCity?.sourceNote || 'Side-by-side US AQI, particulate load, meteorology, and 7-day trajectories.'}
            </p>
          </div>
        </div>

        {multiCityError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-600 dark:text-red-300">
            <span>{multiCityError}</span>
            <button
              type="button"
              onClick={() => loadBenchmark()}
              className="font-semibold underline"
            >
              Retry
            </button>
          </div>
        )}

        {multiCityLoading && !multiCity ? (
          <div className="h-56 animate-pulse rounded-xl bg-[#F0EEF9] dark:bg-[#202033]" />
        ) : multiCity ? (
          <>
            {/* Cleanest vs Most Polluted Highlight Cards */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 dark:bg-emerald-500/10">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Cleanest Benchmarked City
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="font-display text-2xl font-bold text-[#181826] dark:text-[#F5F3FF]">
                    {multiCity.cleanestCity?.city ?? 'Unavailable'}
                  </span>
                  <span className="font-mono text-2xl font-bold text-emerald-500 tabular-nums">
                    {multiCity.cleanestCity ? `${multiCity.cleanestCity.aqi} AQI` : '—'}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 dark:bg-rose-500/10">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Most Polluted Benchmarked City
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="font-display text-2xl font-bold text-[#181826] dark:text-[#F5F3FF]">
                    {multiCity.mostPollutedCity?.city ?? 'Unavailable'}
                  </span>
                  <span className="font-mono text-2xl font-bold text-rose-500 tabular-nums">
                    {multiCity.mostPollutedCity ? `${multiCity.mostPollutedCity.aqi} AQI` : '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* 5-City Comparison Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E2DFF0] text-[11px] font-semibold uppercase tracking-wider text-[#5E5E75] dark:border-[#303044] dark:text-[#A1A1B5]">
                    <th className="py-3 pr-4">City</th>
                    <th className="py-3 px-3 text-right">US AQI</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Driver</th>
                    <th className="py-3 px-3 text-right">PM2.5</th>
                    <th className="py-3 px-3 text-right">PM10</th>
                    <th className="py-3 px-3 text-right">24h Δ PM2.5</th>
                    <th className="py-3 px-3 text-right">Temp</th>
                    <th className="py-3 px-3 text-right">Humidity</th>
                    <th className="py-3 pl-3 text-right">Wind</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EEF9] dark:divide-[#303044]/60">
                  {multiCity.cities.map((row) => (
                    <tr key={row.city} className="h-12 transition-colors hover:bg-[#F7F7FC] dark:hover:bg-[#202033]/70">
                      <td className="py-2.5 pr-4 font-semibold text-[#181826] dark:text-[#F5F3FF] whitespace-nowrap">
                        {row.city}
                        <span className="ml-2 text-[10px] font-normal text-[#5E5E75] dark:text-[#A1A1B5]">
                          {row.dataKind === 'station_observation' ? 'Station' : 'Modeled'}
                        </span>
                      </td>
                      <td
                        className="py-2.5 px-3 text-right font-mono font-bold tabular-nums"
                        style={{ color: getAqiHexColor(row.aqi) }}
                      >
                        {row.aqi !== null ? Math.round(row.aqi) : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#5E5E75] dark:text-[#A1A1B5] whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-[#7C3AED] dark:text-[#A78BFA] whitespace-nowrap">
                        {row.dominantPollutant}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                        {row.pm25 !== null ? `${row.pm25}` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                        {row.pm10 !== null ? `${row.pm10}` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                        {row.pm25Change24h !== null
                          ? `${row.pm25Change24h > 0 ? `+${row.pm25Change24h}` : row.pm25Change24h}`
                          : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                        {row.temperatureC !== null ? `${row.temperatureC}°C` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                        {row.humidityPct !== null ? `${row.humidityPct}%` : 'N/A'}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {row.windSpeedKmh !== null ? `${row.windSpeedKmh} km/h` : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Graphical Multi-City Comparisons */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-5 dark:border-[#303044] dark:bg-[#202033] lg:col-span-6">
                <h3 className="font-display text-base font-bold text-[#181826] dark:text-[#F5F3FF]">
                  Live AQI &amp; Particulate Comparison
                </h3>
                <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                  US AQI alongside latest hourly PM2.5 and PM10 (µg/m³)
                </p>
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={multiCity.cities} margin={{ top: 10, right: 10, left: -12, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                      <XAxis dataKey="city" tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#191927',
                          border: '1px solid #303044',
                          borderRadius: '10px',
                          color: '#F5F3FF',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="aqi" name="US AQI" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="pm25" name="PM2.5 (µg/m³)" fill="#2DD4BF" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="pm10" name="PM10 (µg/m³)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-5 dark:border-[#303044] dark:bg-[#202033] lg:col-span-6">
                <h3 className="font-display text-base font-bold text-[#181826] dark:text-[#F5F3FF]">
                  7-Day Multi-City Modeled US AQI Trend
                </h3>
                <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                  Daily modeled US AQI progression across all 5 cities (CAMS estimates)
                </p>
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={multiCity.trend7d} margin={{ top: 10, right: 10, left: -12, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#191927',
                          border: '1px solid #303044',
                          borderRadius: '10px',
                          color: '#F5F3FF',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Line type="monotone" dataKey="Delhi" stroke="#EF4444" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="Noida" stroke="#F59E0B" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="Lucknow" stroke="#8B5CF6" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="Mumbai" stroke="#A78BFA" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="Bengaluru" stroke="#10B981" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </section>
    </motion.div>
  );
}
