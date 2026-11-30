import { Bell, Check, Globe, Moon, Plus, Sun, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import type { AlertEvent, AlertRule, CitySearchResult } from '../types/aqi';
import { formatTimestamp } from '../utils/aqiTheme';

interface SettingsPageProps {
  isDark: boolean;
  onToggleTheme: () => void;
  selectedCity: string;
  onSelectCity: (city: CitySearchResult) => void;
  alerts: AlertRule[];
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

const DEFAULT_CITIES: CitySearchResult[] = [
  { name: 'Delhi', country: 'India', latitude: 28.6139, longitude: 77.209 },
  { name: 'Mumbai', country: 'India', latitude: 19.076, longitude: 72.8777 },
  { name: 'Lucknow', country: 'India', latitude: 26.8467, longitude: 80.9462 },
  { name: 'Noida', country: 'India', latitude: 28.5355, longitude: 77.391 },
  { name: 'Bengaluru', country: 'India', latitude: 12.9716, longitude: 77.5946 },
  { name: 'London', country: 'United Kingdom', latitude: 51.5072, longitude: -0.1276 },
  { name: 'Tokyo', country: 'Japan', latitude: 35.6762, longitude: 139.6503 },
];

const AQI_BANDS = [
  { range: '0 – 50', level: 'Good', color: '#10B981', meaning: 'Minimal health risk; ideal for all outdoor activities.' },
  { range: '51 – 100', level: 'Moderate', color: '#A78BFA', meaning: 'Acceptable air quality; unusually sensitive individuals may experience mild symptoms.' },
  { range: '101 – 150', level: 'Unhealthy for Sensitive Groups', color: '#F59E0B', meaning: 'Children, seniors, and people with asthma/heart conditions should limit prolonged exertion.' },
  { range: '151 – 200', level: 'Unhealthy', color: '#F97316', meaning: 'General public may notice airway irritation; shift strenuous workouts indoors.' },
  { range: '201 – 300', level: 'Very Unhealthy', color: '#EF4444', meaning: 'Health alert: everyone should reduce outdoor exposure and wear N95/FFP2 protection outdoors.' },
  { range: '301+', level: 'Hazardous', color: '#E11D48', meaning: 'Emergency ambient conditions; remain indoors with air filtration.' },
];

export function SettingsPage({
  isDark,
  onToggleTheme,
  selectedCity,
  onSelectCity,
  alerts,
  alertHistory,
  alertsLoading = false,
  alertsError = null,
  onRetryAlerts,
  onCreateAlert,
  onToggleAlert,
  onDeleteAlert,
  onAckAlert,
  onClearAlertHistory,
}: SettingsPageProps) {
  const [alertCity, setAlertCity] = useState(selectedCity || 'Delhi');
  const [alertThreshold, setAlertThreshold] = useState('150');
  const [alertLabel, setAlertLabel] = useState('Sensitive Air Alert');
  const [submitting, setSubmitting] = useState(false);
  const [alertError, setAlertError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedCity) {
      setAlertCity(selectedCity);
    }
  }, [selectedCity]);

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
      await onCreateAlert(alertCity.trim() || selectedCity || 'Delhi', num, alertLabel.trim());
    } catch (err) {
      setAlertError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-5xl space-y-8"
    >
      <div>
        <div className="text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
          Workspace Preferences &amp; Platform Methodology
        </div>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#181826] dark:text-[#F5F3FF] sm:text-3xl">
          Settings &amp; Atmospheric Reference
        </h1>
      </div>

      {/* Preferences Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Theme & Appearance */}
        <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
          <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
            Appearance
          </h2>
          <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            Switch between the high-contrast charcoal &amp; violet interface and light daylight mode.
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => !isDark && onToggleTheme()}
              className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${
                isDark
                  ? 'border-[#8B5CF6] bg-[#202033] text-[#F5F3FF] shadow-[0_0_16px_rgba(139,92,246,0.2)]'
                  : 'border-[#E2DFF0] bg-[#F7F7FC] text-[#5E5E75] hover:text-[#181826]'
              }`}
            >
              <Moon className="h-4 w-4 text-[#A78BFA]" />
              <div>
                <div className="text-xs font-bold">Dark Charcoal</div>
                <div className="text-[11px] opacity-75">Violet Telemetry</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => isDark && onToggleTheme()}
              className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${
                !isDark
                  ? 'border-[#8B5CF6] bg-[#F0EEF9] text-[#181826] shadow-[0_0_16px_rgba(139,92,246,0.18)]'
                  : 'border-[#303044] bg-[#202033]/50 text-[#A1A1B5] hover:text-[#F5F3FF]'
              }`}
            >
              <Sun className="h-4 w-4 text-[#8B5CF6]" />
              <div>
                <div className="text-xs font-bold">Light Mode</div>
                <div className="text-[11px] opacity-75">Daylight Surface</div>
              </div>
            </button>
          </div>
        </section>

        {/* Active Monitoring Location */}
        <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
              Primary Monitoring City
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
            Quickly switch your monitored metropolitan grid or use the header search for any global city.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            {DEFAULT_CITIES.map((city) => {
              const active = selectedCity.toLowerCase() === city.name.toLowerCase();
              return (
                <button
                  key={city.name}
                  type="button"
                  onClick={() => onSelectCity(city)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#8B5CF6] text-white shadow-[0_0_14px_rgba(139,92,246,0.3)]'
                      : 'border border-[#E2DFF0] bg-[#F7F7FC] text-[#5E5E75] hover:text-[#181826] dark:border-[#303044] dark:bg-[#202033] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]'
                  }`}
                >
                  {city.name}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* AQI Alert Thresholds */}
      <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
            AQI Threshold Notifications
          </h2>
        </div>
        <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
          Trigger an active alert banner and notification bell indicator when live AQI crosses your threshold.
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
            placeholder="AQI Threshold"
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
            <p className="py-6 text-center text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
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

        {/* Notification History */}
        <div className="mt-6 border-t border-[#E2DFF0] pt-5 dark:border-[#303044]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#5E5E75] dark:text-[#A1A1B5]">
                Persistent Notification History ({alertHistory.length})
              </h3>
              <p className="mt-0.5 text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">
                Records threshold breaches, rapid 6h/24h worsening pollution trends, and 24h forecast escalations.
              </p>
            </div>
            {alertHistory.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onClearAlertHistory().catch((err) => setAlertError((err as Error).message))
                }
                className="rounded-lg border border-[#E2DFF0] px-2.5 py-1 text-[11px] font-semibold text-[#5E5E75] hover:border-red-500/40 hover:text-red-500 dark:border-[#303044] dark:text-[#A1A1B5]"
              >
                Clear History
              </button>
            )}
          </div>

          <div className="mt-3 divide-y divide-[#E2DFF0] dark:divide-[#303044]">
            {alertsLoading && alertHistory.length === 0 ? (
              <div className="my-4 h-20 animate-pulse rounded-xl bg-[#F0EEF9] dark:bg-[#202033]" />
            ) : alertHistory.length === 0 ? (
              <p className="py-4 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                No alert notifications recorded yet.
              </p>
            ) : (
              alertHistory.slice(0, 8).map((ev) => (
                <div key={ev.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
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
                    <p className="mt-0.5 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">{ev.message}</p>
                  </div>
                  {!ev.acknowledged ? (
                    <button
                      type="button"
                      onClick={() =>
                        onAckAlert(ev.id).catch((err) => setAlertError((err as Error).message))
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E2DFF0] px-2 py-1 text-[11px] font-semibold text-[#7C3AED] hover:bg-[#8B5CF6]/10 dark:border-[#303044] dark:text-[#A78BFA]"
                    >
                      <Check className="h-3 w-3" />
                      <span>Ack</span>
                    </button>
                  ) : (
                    <span className="shrink-0 font-mono text-[10px] text-emerald-500">Acked</span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Architecture Pipeline SVG */}
      <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
        <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
          Full-Stack Data &amp; Intelligence Pipeline
        </h2>
        <p className="mt-1 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
          AIRSCAPE integrates real-time atmospheric telemetry, SQLite archival, Random Forest regression, and server-side Gemini grounding.
        </p>
        <div className="mt-5 overflow-x-auto">
          <svg viewBox="0 0 820 170" className="w-full min-w-[640px]" role="img" aria-label="System Architecture Diagram">
            <rect x="10" y="25" width="175" height="115" rx="10" fill="none" stroke="#8B5CF6" strokeWidth="1.5" />
            <text x="97" y="55" textAnchor="middle" fill="#A78BFA" fontSize="12" fontWeight="700">Live Data Sources</text>
            <text x="97" y="80" textAnchor="middle" fill="currentColor" fontSize="11">Open-Meteo CAMS</text>
            <text x="97" y="100" textAnchor="middle" fill="currentColor" fontSize="11">Weather &amp; Geocoding</text>
            <text x="97" y="120" textAnchor="middle" fill="currentColor" fontSize="11">Optional WAQI Feed</text>

            <line x1="185" y1="82" x2="225" y2="82" stroke="#A1A1B5" strokeWidth="1.5" />
            <polygon points="225,77 235,82 225,87" fill="#A1A1B5" />

            <rect x="235" y="25" width="185" height="115" rx="10" fill="none" stroke="#A78BFA" strokeWidth="1.5" />
            <text x="327" y="55" textAnchor="middle" fill="#A78BFA" fontSize="12" fontWeight="700">Backend API &amp; ML</text>
            <text x="327" y="80" textAnchor="middle" fill="currentColor" fontSize="11">Express REST Endpoints</text>
            <text x="327" y="100" textAnchor="middle" fill="currentColor" fontSize="11">SQLite (MySQL-ready)</text>
            <text x="327" y="120" textAnchor="middle" fill="currentColor" fontSize="11">Random Forest Forecast</text>

            <line x1="420" y1="82" x2="460" y2="82" stroke="#A1A1B5" strokeWidth="1.5" />
            <polygon points="460,77 470,82 460,87" fill="#A1A1B5" />

            <rect x="470" y="25" width="155" height="115" rx="10" fill="none" stroke="#8B5CF6" strokeWidth="1.5" />
            <text x="547" y="55" textAnchor="middle" fill="#A78BFA" fontSize="12" fontWeight="700">AI Grounding</text>
            <text x="547" y="80" textAnchor="middle" fill="currentColor" fontSize="11">Gemini API</text>
            <text x="547" y="100" textAnchor="middle" fill="currentColor" fontSize="11">Server-Side Proxy</text>
            <text x="547" y="120" textAnchor="middle" fill="currentColor" fontSize="11">Live Context Injection</text>

            <line x1="625" y1="82" x2="665" y2="82" stroke="#A1A1B5" strokeWidth="1.5" />
            <polygon points="665,77 675,82 665,87" fill="#A1A1B5" />

            <rect x="675" y="25" width="135" height="115" rx="10" fill="none" stroke="#A78BFA" strokeWidth="1.5" />
            <text x="742" y="55" textAnchor="middle" fill="#A78BFA" fontSize="12" fontWeight="700">AIRSCAPE UI</text>
            <text x="742" y="80" textAnchor="middle" fill="currentColor" fontSize="11">React &amp; Tailwind v4</text>
            <text x="742" y="100" textAnchor="middle" fill="currentColor" fontSize="11">Leaflet + OSM Map</text>
            <text x="742" y="120" textAnchor="middle" fill="currentColor" fontSize="11">Recharts Analytics</text>
          </svg>
        </div>
      </section>

      {/* US EPA AQI Reference Scale */}
      <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
        <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
          US EPA Air Quality Index Scale Reference
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2DFF0] text-[11px] font-semibold uppercase tracking-wider text-[#5E5E75] dark:border-[#303044] dark:text-[#A1A1B5]">
                <th className="py-3 pr-4">AQI Range</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 pl-4">Public Health Guidance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EEF9] dark:divide-[#303044]/60">
              {AQI_BANDS.map((b) => (
                <tr key={b.range}>
                  <td className="py-3 pr-4 font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                    {b.range}
                  </td>
                  <td className="py-3 px-4 font-bold whitespace-nowrap" style={{ color: b.color }}>
                    {b.level}
                  </td>
                  <td className="py-3 pl-4 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">{b.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Scientific Methodology */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
          <h3 className="font-display text-base font-bold text-[#181826] dark:text-[#F5F3FF]">
            Random Forest Forecasting Methodology
          </h3>
          <p className="mt-2.5 text-xs leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
            The prediction module trains a 28-tree Random Forest Regressor on at least 48 recent hourly observations,
            incorporating 1h/3h/6h/24h lagged AQI values, cyclical hour-of-day encodings, PM2.5, PM10, NO₂,
            ambient temperature, relative humidity, and wind dispersion speed. Chronological out-of-sample holdout
            residuals produce split-conformal 90% uncertainty bands when at least 12 validation hours exist.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
          <h3 className="font-display text-base font-bold text-[#181826] dark:text-[#F5F3FF]">
            Scientific Integrity &amp; Data Provenance
          </h3>
          <p className="mt-2.5 text-xs leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
            Data is retrieved from real atmospheric feeds (Open-Meteo CAMS gridded models &amp; optional WAQI physical stations) and
            archived in SQLite. Cached fallback readings are only shown if live feeds are unreachable and are
            always explicitly labeled. Recommendations provide general exposure awareness rather than medical advice.
          </p>
        </div>
      </section>
    </motion.div>
  );
}
