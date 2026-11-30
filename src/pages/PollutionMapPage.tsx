import { AlertCircle, MapPin, Navigation } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { PollutionMapView } from '../components/PollutionMapView';
import type { CitySearchResult, CurrentAqiResponse, StationReading } from '../types/aqi';
import { formatTimestamp, getAqiHexColor } from '../utils/aqiTheme';

interface PollutionMapPageProps {
  data: CurrentAqiResponse | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  isDark: boolean;
  onSelectCity: (city: CitySearchResult) => void;
}

const MAP_CITIES: CitySearchResult[] = [
  { name: 'Delhi', country: 'India', latitude: 28.6139, longitude: 77.209 },
  { name: 'Mumbai', country: 'India', latitude: 19.076, longitude: 72.8777 },
  { name: 'Lucknow', country: 'India', latitude: 26.8467, longitude: 80.9462 },
  { name: 'Noida', country: 'India', latitude: 28.5355, longitude: 77.391 },
  { name: 'Bengaluru', country: 'India', latitude: 12.9716, longitude: 77.5946 },
];

export function PollutionMapPage({
  data,
  loading = false,
  error = null,
  onRetry,
  isDark,
  onSelectCity,
}: PollutionMapPageProps) {
  const [selectedStation, setSelectedStation] = useState<StationReading | null>(null);

  useEffect(() => {
    if (data?.nearbyStations?.length) {
      setSelectedStation(data.nearbyStations[0]);
    } else {
      setSelectedStation(null);
    }
  }, [data?.city, data?.nearbyStations]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-20 animate-pulse rounded-2xl border border-[#E2DFF0] bg-white dark:border-[#303044] dark:bg-[#191927]" />
        <div className="h-24 animate-pulse rounded-2xl border border-[#E2DFF0] bg-white dark:border-[#303044] dark:bg-[#191927]" />
        <div className="h-[480px] animate-pulse rounded-2xl border border-[#E2DFF0] bg-white dark:border-[#303044] dark:bg-[#191927]" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-white p-6 text-red-900 dark:bg-[#191927] dark:text-red-200">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
          <div className="space-y-3">
            <h2 className="font-display text-base font-bold">Unable to Load Modeled Pollution Map</h2>
            <p className="text-sm">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#7C3AED]"
              >
                Retry Connection
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const stations = data?.nearbyStations ?? [];
  const sortedByCleanest = [...stations].sort((a, b) => (a.aqi ?? 999) - (b.aqi ?? 999));

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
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
            {data?.dataKind === 'station_observation'
              ? 'Spatial Monitoring'
              : 'Modeled Grid Visualization'}{' '}
            · OpenStreetMap · {data?.gridResolution ?? 'Atmospheric Grid'}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#181826] dark:text-[#F5F3FF] sm:text-3xl">
            {data?.dataKind === 'station_observation'
              ? `${data?.city ?? 'City'} Station Map`
              : `${data?.city ?? 'City Grid'} Modeled Pollution Map`}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F0EEF9] p-1 dark:bg-[#202033]">
          {MAP_CITIES.map((city) => {
            const active = data?.city.toLowerCase() === city.name.toLowerCase();
            return (
              <button
                key={city.name}
                type="button"
                onClick={() => onSelectCity(city)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#8B5CF6] text-white shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                    : 'text-[#5E5E75] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]'
                }`}
              >
                {city.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-5 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
        <span className="font-semibold text-[#181826] dark:text-[#F5F3FF]">AQI Scale:</span>
        {[
          { label: 'Good (0–50)', color: '#10B981' },
          { label: 'Moderate (51–100)', color: '#A78BFA' },
          { label: 'Sensitive (101–150)', color: '#F59E0B' },
          { label: 'Unhealthy (151–200)', color: '#F97316' },
          { label: 'Very Unhealthy (201–300)', color: '#EF4444' },
          { label: 'Hazardous (301+)', color: '#E11D48' },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
            <span>{item.label}</span>
          </div>
        ))}
      </div>

      {data?.stationDisclosure && (
        <p className="text-xs leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
          <strong>Source ({data.source}):</strong> {data.stationDisclosure}
        </p>
      )}

      {data?.hotspotSummary && (
        <section className="rounded-2xl border border-[#E2DFF0] bg-white p-4 dark:border-[#303044] dark:bg-[#191927]">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] px-3.5 py-2.5 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5E5E75] dark:text-[#A1A1B5]">
                Peak Grid Point
              </div>
              <div className="mt-1 truncate text-xs font-bold text-[#181826] dark:text-[#F5F3FF]">
                {data.hotspotSummary.peakLocation}
              </div>
              <div
                className="font-mono text-sm font-bold tabular-nums"
                style={{ color: getAqiHexColor(data.hotspotSummary.peakAqi) }}
              >
                {data.hotspotSummary.peakAqi !== null ? `${data.hotspotSummary.peakAqi} AQI` : 'N/A'}
              </div>
            </div>

            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] px-3.5 py-2.5 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5E5E75] dark:text-[#A1A1B5]">
                Cleanest Location
              </div>
              <div className="mt-1 truncate text-xs font-bold text-[#181826] dark:text-[#F5F3FF]">
                {data.hotspotSummary.cleanestLocation}
              </div>
              <div
                className="font-mono text-sm font-bold tabular-nums"
                style={{ color: getAqiHexColor(data.hotspotSummary.cleanestAqi) }}
              >
                {data.hotspotSummary.cleanestAqi !== null ? `${data.hotspotSummary.cleanestAqi} AQI` : 'N/A'}
              </div>
            </div>

            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] px-3.5 py-2.5 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5E5E75] dark:text-[#A1A1B5]">
                Modeled Grid Points ≥151 AQI
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                {data.hotspotSummary.elevatedCount}{' '}
                <span className="text-xs font-normal text-[#5E5E75] dark:text-[#A1A1B5]">
                  ({data.hotspotSummary.severeCount} severe)
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] px-3.5 py-2.5 dark:border-[#303044] dark:bg-[#202033]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5E5E75] dark:text-[#A1A1B5]">
                Modeled Grid Variation (Spread)
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-[#7C3AED] tabular-nums dark:text-[#A78BFA]">
                {data.hotspotSummary.spreadAqi !== null ? `${data.hotspotSummary.spreadAqi} pts` : 'N/A'}
              </div>
            </div>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
            {data.hotspotSummary.detectionNote}
            {data.hotspotSummary.spreadAqi === 0 &&
              ' All displayed grid points currently share the exact same ~11–40 km modeled cell value (0 pts variation).'}
          </p>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <PollutionMapView
            centerLat={data?.latitude ?? 28.6139}
            centerLon={data?.longitude ?? 77.209}
            stations={stations}
            selectedStationId={selectedStation?.id ?? null}
            onSelectStation={setSelectedStation}
            isDark={isDark}
            heightClass="h-[380px] sm:h-[560px]"
          />
        </div>

        <div className="flex flex-col justify-between space-y-6 rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927] lg:col-span-4">
          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
              <span>{selectedStation?.observationLabel || 'Selected Station'}</span>
              {selectedStation && (
                <span className="font-mono text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                  {selectedStation.latitude.toFixed(3)}, {selectedStation.longitude.toFixed(3)}
                </span>
              )}
            </div>

            {selectedStation ? (
              <div className="mt-3 space-y-5">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
                      {selectedStation.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                      {selectedStation.category} · Updated {formatTimestamp(selectedStation.updatedAt)}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[#7C3AED] dark:text-[#A78BFA]">
                      Modeled Grid Variation: {selectedStation.hotspotSeverity ?? 'baseline'}
                      {selectedStation.deltaFromGridMean !== null &&
                        selectedStation.deltaFromGridMean !== undefined &&
                        (selectedStation.deltaFromGridMean === 0
                          ? ' · 0 vs grid mean (shared cell value)'
                          : ` · ${
                              selectedStation.deltaFromGridMean > 0
                                ? `+${selectedStation.deltaFromGridMean}`
                                : selectedStation.deltaFromGridMean
                            } vs grid mean`)}
                    </p>
                  </div>
                  <div
                    className="font-mono text-4xl font-bold tabular-nums"
                    style={{ color: getAqiHexColor(selectedStation.aqi) }}
                  >
                    {selectedStation.aqi !== null ? Math.round(selectedStation.aqi) : 'N/A'}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'PM2.5', val: selectedStation.pm25 },
                    { label: 'PM10', val: selectedStation.pm10 },
                    { label: 'NO₂', val: selectedStation.no2 },
                    { label: 'SO₂', val: selectedStation.so2 },
                    { label: 'CO', val: selectedStation.co },
                    { label: 'O₃', val: selectedStation.o3 },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-3 dark:border-[#303044] dark:bg-[#202033]"
                    >
                      <div className="text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">{m.label}</div>
                      <div className="mt-0.5 font-mono text-sm font-bold text-[#181826] tabular-nums dark:text-[#F5F3FF]">
                        {m.val !== null ? m.val : 'N/A'}
                      </div>
                      {m.val !== null && (
                        <div className="font-mono text-[10px] text-[#5E5E75] dark:text-[#A1A1B5]">µg/m³</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#5E5E75] dark:text-[#A1A1B5]">
                {stations.length === 0
                  ? 'Individual station readings are currently unavailable.'
                  : 'Click a marker on the map to inspect station telemetry.'}
              </p>
            )}
          </div>

          <div className="border-t border-[#E2DFF0] pt-5 dark:border-[#303044]">
            <div className="flex items-center gap-2">
              <Navigation className="h-3.5 w-3.5 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
              <h3 className="text-xs font-bold tracking-wider uppercase text-[#5E5E75] dark:text-[#A1A1B5]">
                {stations[0]?.observationType === 'station_observation'
                  ? 'Nearby Stations (Cleanest First)'
                  : 'Modeled Grid Locations (Cleanest First)'}
              </h3>
            </div>

            <div className="mt-3 divide-y divide-[#E2DFF0] dark:divide-[#303044]">
              {sortedByCleanest.length === 0 ? (
                <p className="py-4 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                  No individual station points available.
                </p>
              ) : (
                sortedByCleanest.map((st) => {
                  const active = selectedStation?.id === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSelectedStation(st)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2.5 text-left transition-colors ${
                        active
                          ? 'bg-[#8B5CF6]/15 dark:bg-[#202033]'
                          : 'hover:bg-[#F7F7FC] dark:hover:bg-[#202033]/60'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#8B5CF6] dark:text-[#A78BFA]" />
                        <span className="truncate text-xs font-semibold text-[#181826] dark:text-[#F5F3FF]">
                          {st.name}
                        </span>
                        {st.hotspotSeverity && st.hotspotSeverity !== 'low' && (
                          <span className="shrink-0 font-mono text-[10px] uppercase text-amber-600 dark:text-amber-400">
                            · {st.hotspotSeverity}
                          </span>
                        )}
                      </div>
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
    </motion.div>
  );
}
