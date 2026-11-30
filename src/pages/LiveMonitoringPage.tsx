import { AlertCircle, AlertTriangle, Bell, Check, Info, Plus, Search, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AlertEvent, AlertRule, CurrentAqiResponse } from '../types/aqi';
import { formatTimestamp, getAqiHexColor } from '../utils/aqiTheme';

interface LiveMonitoringPageProps {
  data: CurrentAqiResponse | null;
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  alerts: AlertRule[];
  activeAlerts: AlertEvent[];
  alertHistory: AlertEvent[];
  alertsLoading?: boolean;
  alertsError?: string | null;
  onRetryAlerts?: () => void;
  onCreateAlert: (city: string, threshold: number, label: string) => Promise<void>;
  onToggleAlert: (id: number, enabled: boolean) => Promise<void>;
  onDeleteAlert: (id: number) => Promise<void>;
  onAckAlert: (id: number) => Promise<void>;
  onClearAlertHistory: () => Promise<void>;
}

export function LiveMonitoringPage({
  data,
  loading,
  error = null,
  onRetry,
  alerts,
  activeAlerts,
  alertHistory,
  alertsLoading = false,
  alertsError = null,
  onRetryAlerts,
  onCreateAlert,
  onToggleAlert,
  onDeleteAlert,
  onAckAlert,
  onClearAlertHistory,
}: LiveMonitoringPageProps) {
  const [stationFilter, setStationFilter] = useState('');
  const [alertCity, setAlertCity] = useState(data?.city || 'Delhi');
  const [alertThreshold, setAlertThreshold] = useState('150');
  const [alertLabel, setAlertLabel] = useState('Sensitive Air Alert');
  const [submitting, setSubmitting] = useState(false);
  const [alertError, setAlertError] = useState<string | null>(null);

  useEffect(() => {
    if (data?.city) {
      setAlertCity(data.city);
    }
  }, [data?.city]);

  const stations = (data?.nearbyStations ?? []).filter((s) =>
    s.name.toLowerCase().includes(stationFilter.trim().toLowerCase())
  );

  async function handleAddAlert(e: FormEvent) {
    e.preventDefault();
    setAlertError(null);
    const num = Number(alertThreshold);
    if (!Number.isFinite(num) || num < 20 || num > 500) {
      setAlertError('Enter a threshold between 20 and 500.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateAlert(alertCity.trim() || data?.city || 'Delhi', num, alertLabel.trim());
    } catch (err) {
      setAlertError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  const isStationData = data?.dataKind === 'station_observation';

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
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="font-semibold text-[#8B5CF6] underline dark:text-[#A78BFA]"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
            {isStationData ? 'Live Station Telemetry' : 'Modeled Grid Telemetry'} ·{' '}
            {data?.source ?? 'Atmospheric Feed'}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#181826] dark:text-[#F5F3FF] sm:text-3xl">
            {data?.city ?? 'Loading'} {isStationData ? 'Monitoring Grid' : 'Modeled Grid Points'}
          </h1>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#5E5E75] dark:text-[#A1A1B5]" />
          <input
            type="text"
            value={stationFilter}
            onChange={(e) => setStationFilter(e.target.value)}
            placeholder={isStationData ? 'Filter monitoring stations...' : 'Filter modeled grid points...'}
            className="h-9 w-full rounded-lg border border-[#E2DFF0] bg-white pl-9 pr-3 text-xs text-[#181826] placeholder:text-[#5E5E75] focus:border-[#8B5CF6] focus:outline-none dark:border-[#303044] dark:bg-[#191927] dark:text-[#F5F3FF] dark:placeholder:text-[#A1A1B5]"
          />
        </div>
      </div>

      {data?.stationDisclosure && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#E2DFF0] bg-white px-4 py-3 text-xs text-[#5E5E75] dark:border-[#303044] dark:bg-[#191927] dark:text-[#A1A1B5]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#8B5CF6] dark:text-[#A78BFA]" />
          <span>{data.stationDisclosure}</span>
        </div>
      )}

      {/* Station Telemetry Table */}
      <section className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]">
        {loading && !data ? (
          <div className="h-48 animate-pulse rounded-xl bg-[#F0EEF9] dark:bg-[#202033]" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2DFF0] text-[11px] font-semibold tracking-wider uppercase text-[#5E5E75] dark:border-[#303044] dark:text-[#A1A1B5]">
                  <th className="py-3 pr-4">
                    {isStationData ? 'Monitoring Station' : 'Modeled Grid Location'}
                  </th>
                  <th className="py-3 px-3">Data Type</th>
                  <th className="py-3 px-3 text-right">US AQI</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">PM2.5 (µg/m³)</th>
                  <th className="py-3 px-3 text-right">PM10 (µg/m³)</th>
                  <th className="py-3 px-3 text-right">NO₂ (µg/m³)</th>
                  <th className="py-3 px-3 text-right">SO₂ (µg/m³)</th>
                  <th className="py-3 px-3 text-right">CO (µg/m³)</th>
                  <th className="py-3 px-3 text-right">O₃ (µg/m³)</th>
                  <th className="py-3 pl-3 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EEF9] dark:divide-[#303044]/60">
                {stations.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-sm text-[#5E5E75] dark:text-[#A1A1B5]">
                      {stationFilter
                        ? `No grid locations match "${stationFilter}".`
                        : 'Individual modeled grid point readings are currently unavailable.'}
                    </td>
                  </tr>
                ) : (
                  stations.map((st) => (
                    <tr key={st.id} className="h-12 transition-colors hover:bg-[#F7F7FC] dark:hover:bg-[#202033]/70">
                      <td className="py-2.5 pr-4 font-semibold text-[#181826] dark:text-[#F5F3FF] whitespace-nowrap">
                        {st.name}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#7C3AED] dark:text-[#A78BFA] whitespace-nowrap">
                        {st.observationType === 'station_observation'
                          ? 'Live Sensor'
                          : st.observationType === 'modeled_grid'
                            ? 'Modeled Grid'
                            : 'Unavailable'}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right font-mono font-bold tabular-nums"
                        style={{ color: getAqiHexColor(st.aqi) }}
                      >
                        {st.aqi !== null ? Math.round(st.aqi) : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#5E5E75] dark:text-[#A1A1B5] whitespace-nowrap">
                        {st.category}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">{st.pm25 ?? 'N/A'}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">{st.pm10 ?? 'N/A'}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">{st.no2 ?? 'N/A'}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">{st.so2 ?? 'N/A'}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">{st.co ?? 'N/A'}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">{st.o3 ?? 'N/A'}</td>
                      <td className="py-2.5 pl-3 text-right font-mono text-xs text-[#5E5E75] tabular-nums whitespace-nowrap dark:text-[#A1A1B5]">
                        {formatTimestamp(st.updatedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
          <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
            {isStationData
              ? 'Station Particulate Comparison (µg/m³)'
              : 'Modeled Grid Particulate Comparison (µg/m³)'}
          </h2>
          <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            Fine (PM2.5) vs. coarse (PM10) concentrations across local coordinates
          </p>
          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stations.map((s) => ({
                  name: s.name.split(' ').slice(0, 2).join(' '),
                  pm25: s.pm25,
                  pm10: s.pm10,
                }))}
                margin={{ top: 10, right: 10, left: -16, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#303044" strokeOpacity={0.35} vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#A1A1B5" axisLine={false} tickLine={false} />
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
                <Bar dataKey="pm25" name="PM2.5 (µg/m³)" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pm10" name="PM10 (µg/m³)" fill="#A78BFA" fillOpacity={0.55} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
              AQI Threshold Notifications
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            Trigger an immediate header warning when live AQI crosses your chosen threshold
          </p>

          <form onSubmit={handleAddAlert} className="mt-5 grid gap-2.5 sm:grid-cols-4">
            <input
              type="text"
              value={alertCity}
              onChange={(e) => setAlertCity(e.target.value)}
              placeholder="City"
              required
              className="h-9 rounded-lg border border-[#E2DFF0] bg-[#F7F7FC] px-3 text-xs text-[#181826] focus:border-[#8B5CF6] focus:outline-none dark:border-[#303044] dark:bg-[#202033] dark:text-[#F5F3FF]"
            />
            <input
              type="number"
              min={20}
              max={500}
              value={alertThreshold}
              onChange={(e) => setAlertThreshold(e.target.value)}
              placeholder="AQI"
              required
              className="h-9 rounded-lg border border-[#E2DFF0] bg-[#F7F7FC] px-3 font-mono text-xs text-[#181826] tabular-nums focus:border-[#8B5CF6] focus:outline-none dark:border-[#303044] dark:bg-[#202033] dark:text-[#F5F3FF]"
            />
            <input
              type="text"
              value={alertLabel}
              onChange={(e) => setAlertLabel(e.target.value)}
              placeholder="Alert label"
              className="h-9 rounded-lg border border-[#E2DFF0] bg-[#F7F7FC] px-3 text-xs text-[#181826] focus:border-[#8B5CF6] focus:outline-none dark:border-[#303044] dark:bg-[#202033] dark:text-[#F5F3FF]"
            />
            <button
              type="submit"
              disabled={submitting}
              className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#8B5CF6] px-3 text-xs font-semibold text-white shadow-[0_0_16px_rgba(139,92,246,0.25)] transition-colors hover:bg-[#7C3AED] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Rule</span>
            </button>
          </form>

          {(alertError || alertsError) && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
              <span>{alertError || alertsError}</span>
              {alertsError && onRetryAlerts && (
                <button type="button" onClick={onRetryAlerts} className="font-semibold underline">
                  Retry
                </button>
              )}
            </div>
          )}

          <div className="mt-5 divide-y divide-[#E2DFF0] border-t border-[#E2DFF0] dark:divide-[#303044] dark:border-[#303044]">
            {alertsLoading && alerts.length === 0 ? (
              <div className="my-4 h-24 animate-pulse rounded-xl bg-[#F0EEF9] dark:bg-[#202033]" />
            ) : alerts.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                No threshold alerts configured yet.
              </p>
            ) : (
              alerts.map((rule) => (
                <div key={rule.id} className="flex items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#181826] dark:text-[#F5F3FF]">
                      {rule.city} · AQI &gt;{' '}
                      <span className="font-mono tabular-nums">{rule.threshold}</span>
                    </div>
                    <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">{rule.label}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onToggleAlert(rule.id, !rule.enabled).catch((err) =>
                          setAlertError((err as Error).message)
                        )
                      }
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        rule.enabled
                          ? 'bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#A78BFA]'
                          : 'border border-[#E2DFF0] text-[#5E5E75] dark:border-[#303044] dark:text-[#A1A1B5]'
                      }`}
                    >
                      {rule.enabled ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDeleteAlert(rule.id).catch((err) => setAlertError((err as Error).message))
                      }
                      aria-label={`Delete alert for ${rule.city}`}
                      className="rounded-md p-1.5 text-[#5E5E75] hover:text-red-500 dark:text-[#A1A1B5]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Smart Alert Evaluations & Persistent Notification History */}
      <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
                Smart Alert Log &amp; Trend Warnings
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
              Monitors user thresholds, 6h/24h worsening pollution surges, and 24h Random Forest escalation alerts. Modeled-data alerts are explicitly labeled.
            </p>
          </div>
          {alertHistory.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onClearAlertHistory().catch((err) => setAlertError((err as Error).message))
              }
              className="rounded-lg border border-[#E2DFF0] px-3 py-1.5 text-xs font-semibold text-[#5E5E75] transition-colors hover:border-red-500/40 hover:text-red-500 dark:border-[#303044] dark:text-[#A1A1B5]"
            >
              Clear History
            </button>
          )}
        </div>

        {activeAlerts.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Currently Active for {data?.city}
            </div>
            {activeAlerts.map((ev, idx) => (
              <div
                key={`active-${ev.alertType}-${idx}`}
                className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200"
              >
                <span className="font-mono font-bold uppercase">
                  [{ev.dataSourceKind === 'station_observation' ? 'Live Ground Station' : 'Modeled CAMS Estimate'}]
                </span>{' '}
                {ev.message.replace(
                  /^\[(?:Modeled CAMS Estimate|Live Ground Station|Modeled Forecast Estimate)\]\s*/i,
                  ''
                )}
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 divide-y divide-[#E2DFF0] border-t border-[#E2DFF0] dark:divide-[#303044] dark:border-[#303044]">
          {alertsLoading && alertHistory.length === 0 ? (
            <div className="my-4 h-20 animate-pulse rounded-xl bg-[#F0EEF9] dark:bg-[#202033]" />
          ) : alertHistory.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
              No smart alert events logged yet.
            </p>
          ) : (
            alertHistory.slice(0, 10).map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-[#181826] dark:text-[#F5F3FF]">{ev.city}</span>
                    <span className="font-mono text-[10px] uppercase text-[#7C3AED] dark:text-[#A78BFA]">
                      {ev.alertType.replace('_', ' ')}
                    </span>
                    <span className="font-mono text-[10px] text-[#5E5E75] dark:text-[#A1A1B5]">
                      [{ev.dataSourceKind === 'station_observation' ? 'Live Ground Station' : 'Modeled CAMS Estimate'}]
                    </span>
                    <span className="font-mono text-[10px] text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                      {formatTimestamp(ev.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">{ev.message}</p>
                </div>

                {!ev.acknowledged ? (
                  <button
                    type="button"
                    onClick={() =>
                      onAckAlert(ev.id).catch((err) => setAlertError((err as Error).message))
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E2DFF0] px-2.5 py-1 text-xs font-semibold text-[#7C3AED] transition-colors hover:bg-[#8B5CF6]/10 dark:border-[#303044] dark:text-[#A78BFA]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Acknowledge</span>
                  </button>
                ) : (
                  <span className="shrink-0 font-mono text-[10px] text-emerald-500">Acknowledged</span>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </motion.div>
  );
}
