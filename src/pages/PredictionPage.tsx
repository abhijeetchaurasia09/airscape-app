import { AlertCircle, AlertTriangle, Cpu, Info } from 'lucide-react';
import { motion } from 'motion/react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PredictionResponse } from '../types/aqi';

interface PredictionPageProps {
  prediction: PredictionResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function PredictionPage({ prediction, loading, error, onRetry }: PredictionPageProps) {
  if (loading && !prediction) {
    return (
      <div className="space-y-6">
        <div className="h-20 animate-pulse rounded-2xl bg-white dark:bg-[#191927]" />
        <div className="h-80 animate-pulse rounded-2xl bg-white dark:bg-[#191927]" />
      </div>
    );
  }

  if (error && !prediction) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-white p-6 text-red-700 dark:bg-[#191927] dark:text-red-300">
        <p className="text-sm">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_16px_rgba(139,92,246,0.3)] transition-colors hover:bg-[#7C3AED]"
        >
          Retry Forecast
        </button>
      </div>
    );
  }

  if (!prediction) return null;

  if (!prediction.available) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-white p-6 text-amber-900 dark:bg-[#191927] dark:text-amber-200">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div className="space-y-2">
            <h2 className="font-display text-base font-bold">
              Insufficient Training Data for {prediction.city}
            </h2>
            <p className="text-sm leading-relaxed">{prediction.reason}</p>
            <p className="text-xs opacity-80">
              AIRSCAPE refuses to fabricate synthetic forecasts when valid historical atmospheric observations are unavailable.
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_16px_rgba(139,92,246,0.3)] transition-colors hover:bg-[#7C3AED]"
            >
              Retry Forecast
            </button>
          </div>
        </div>
      </div>
    );
  }

  const formatLocalChartHour = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Asia/Kolkata',
    });

  const formatLocalDateTime = (iso: string) =>
    `${new Date(iso).toLocaleString('en-IN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Asia/Kolkata',
    })} IST`;

  const chartData = prediction.points.map((pt) => ({
    ...pt,
    label: formatLocalChartHour(pt.time),
    bandBase: pt.lowerBound,
    bandWidth:
      pt.upperBound !== null && pt.lowerBound !== null ? Math.max(0, pt.upperBound - pt.lowerBound) : null,
  }));

  const forecastOnly = prediction.points.filter((p) => p.isEstimate && p.predictedAqi !== null);
  const forecastHorizonHours = forecastOnly.length || 24;
  const peakPredicted = forecastOnly.reduce(
    (max, p) => ((p.predictedAqi ?? 0) > (max.predictedAqi ?? 0) ? p : max),
    forecastOnly[0]
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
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
            Retry Forecast
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
            {prediction.modelName} · {prediction.trainingSamples} hourly observations
            {loading ? ' · Refreshing...' : ''}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#181826] dark:text-[#F5F3FF] sm:text-3xl">
            {forecastHorizonHours}-Hour Statistical Random Forest Forecast — {prediction.city}
          </h1>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-[#E2DFF0] bg-white px-3.5 py-2 text-xs text-[#5E5E75] dark:border-[#303044] dark:bg-[#191927] dark:text-[#A1A1B5]">
          <Info className="h-4 w-4 shrink-0 text-[#8B5CF6] dark:text-[#A78BFA]" />
          <span>Custom ML forecast estimates on modeled CAMS history — not physical sensor readings.</span>
        </div>
      </div>

      {/* Model Type, Past-Data Validation MAE & Uncertainty Note */}
      <div className="rounded-2xl border border-[#E2DFF0] bg-white px-5 py-4 text-xs text-[#5E5E75] dark:border-[#303044] dark:bg-[#191927] dark:text-[#A1A1B5]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-[#181826] dark:text-[#F5F3FF]">
            Model Type: <span className="text-[#7C3AED] dark:text-[#A78BFA]">{prediction.modelName}</span>
            {prediction.modelKind === 'custom_ml'
              ? ' (trained in-app on past hourly data, not upstream CAMS forecast)'
              : prediction.modelKind === 'cams_forecast'
                ? ' (upstream CAMS atmospheric forecast)'
                : ''}
          </div>
          {prediction.validationLabel && (
            <span className="font-mono font-semibold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
              {prediction.validationLabel}
            </span>
          )}
        </div>
        <p className="mt-1.5 leading-relaxed">
          <strong className="text-[#181826] dark:text-[#F5F3FF]">Uncertainty Note:</strong>{' '}
          {prediction.uncertaintyNote || prediction.summaryNote}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]">
          <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">Estimated Next-{forecastHorizonHours}h Peak</div>
          <div className="mt-2 font-mono text-3xl font-bold text-[#8B5CF6] tabular-nums dark:text-[#A78BFA]">
            {peakPredicted?.predictedAqi ?? '—'}{' '}
            <span className="text-xs font-normal text-[#5E5E75] dark:text-[#A1A1B5]">
              at {peakPredicted ? formatLocalDateTime(peakPredicted.time) : '—'}
            </span>
          </div>
        </div>
        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]">
          <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">Validation RMSE</div>
          <div className="mt-2 font-mono text-3xl font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
            {prediction.metrics?.rmse ?? '—'}{' '}
            <span className="text-xs font-normal text-[#5E5E75] dark:text-[#A1A1B5]">AQI pts</span>
          </div>
        </div>
        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]">
          <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">Past-Data Validation MAE</div>
          <div className="mt-2 font-mono text-3xl font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
            {prediction.metrics?.mae ?? '—'}{' '}
            <span className="text-xs font-normal text-[#5E5E75] dark:text-[#A1A1B5]">AQI pts</span>
          </div>
        </div>
        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]">
          <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">Holdout R² Fit</div>
          <div className="mt-2 font-mono text-3xl font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
            {prediction.metrics?.r2 ?? '—'}
          </div>
        </div>
      </div>

      {/* Wide Forecast Chart */}
      <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
        <div>
          <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
            Historical Modeled vs. {forecastHorizonHours}-Hour Statistical Random Forest Forecast
            {prediction.confidenceAvailable ? ' (90% interval)' : ''}
          </h2>
          <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            Solid violet line: Past 24h modeled US AQI (CAMS) · Dashed amber line: statistical Random Forest forecast{prediction.confidenceAvailable ? ' (90% interval)' : ''} in IST · {prediction.confidenceMethod}
          </p>
        </div>

        <div className="mt-5 h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={4} stroke="#A1A1B5" axisLine={false} tickLine={false} />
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

              {prediction.confidenceAvailable && (
                <>
                  <Area
                    type="monotone"
                    dataKey="bandBase"
                    stackId="conf"
                    stroke="none"
                    fill="transparent"
                    legendType="none"
                    name="Lower Bound Base"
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
                stroke="#8B5CF6"
                strokeWidth={2.5}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="predictedAqi"
                name="Predicted US AQI (Estimate)"
                stroke="#F59E0B"
                strokeWidth={2.5}
                strokeDasharray="6 4"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Feature Importance + Hourly Schedule */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
              Random Forest Feature Importance (%)
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            Relative contribution of pollutant lags and meteorological dispersion signals
          </p>

          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={prediction.featureImportance}
                layout="vertical"
                margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="label" width={140} tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#191927',
                    border: '1px solid #303044',
                    borderRadius: '10px',
                    color: '#F5F3FF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="importance" name="Importance (%)" fill="#8B5CF6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
          <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
            {forecastHorizonHours}-Hour Forecast Schedule (Estimates)
          </h2>
          <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            Next {forecastHorizonHours} hours in IST (Asia/Kolkata){prediction.confidenceAvailable ? ' · statistical Random Forest forecast (90% interval)' : ''} · Generated {formatLocalDateTime(prediction.generatedAt)}
          </p>

          <div className="mt-5 max-h-72 overflow-y-auto rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] px-4 dark:border-[#303044] dark:bg-[#202033]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#F7F7FC] dark:bg-[#202033]">
                <tr className="border-b border-[#E2DFF0] text-[11px] font-semibold uppercase tracking-wider text-[#5E5E75] dark:border-[#303044] dark:text-[#A1A1B5]">
                  <th className="py-3 pr-3">Forecast Time</th>
                  <th className="py-3 px-2 text-right">Est. AQI</th>
                  <th className="py-3 px-2 text-right">90% Interval</th>
                  <th className="py-3 px-2 text-right">Temp</th>
                  <th className="py-3 pl-2 text-right">Wind</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DFF0] dark:divide-[#303044]/70">
                {forecastOnly.map((pt) => (
                  <tr key={pt.time}>
                    <td className="py-2.5 pr-3 font-mono text-[#181826] tabular-nums dark:text-[#F5F3FF] whitespace-nowrap">
                      {formatLocalDateTime(pt.time)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-[#A78BFA] tabular-nums">
                      {pt.predictedAqi}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                      {pt.lowerBound !== null && pt.upperBound !== null ? `${pt.lowerBound}–${pt.upperBound}` : 'Withheld'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                      {pt.temperatureC !== null ? `${pt.temperatureC}°C` : '—'}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                      {pt.windSpeedKmh !== null ? `${pt.windSpeedKmh} km/h` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {prediction.driverInsights && prediction.driverInsights.length > 0 && (
        <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
          <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
            Major Drivers Behind Predicted Trajectory
          </h2>
          <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            Interpretable breakdown of model feature importances, historical validation fit, and meteorological dispersion signals
          </p>
          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#181826] dark:text-[#F5F3FF]/90">
            {prediction.driverInsights.map((insight, idx) => (
              <li key={idx} className="flex gap-3 rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-3.5 dark:border-[#303044] dark:bg-[#202033]">
                <span className="font-mono text-xs font-bold text-[#8B5CF6] dark:text-[#A78BFA]">
                  0{idx + 1}
                </span>
                <span className="text-xs leading-relaxed sm:text-sm">{insight}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </motion.div>
  );
}
