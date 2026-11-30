import L from 'leaflet';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StationReading } from '../types/aqi';
import { formatTimestamp, getAqiHexColor } from '../utils/aqiTheme';

interface PollutionMapViewProps {
  centerLat: number;
  centerLon: number;
  stations: StationReading[];
  selectedStationId: string | null;
  onSelectStation: (station: StationReading) => void;
  isDark?: boolean;
  heightClass?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMetric(val: number | null, unit = 'µg/m³'): string {
  return val !== null && Number.isFinite(val) ? `${val} ${unit}` : 'N/A';
}

function createMarkerIcon(
  aqi: number | null,
  isSelected: boolean,
  observationType: StationReading['observationType']
): L.DivIcon {
  const color = getAqiHexColor(aqi);
  const aqiDisplay = aqi !== null && Number.isFinite(aqi) ? String(Math.round(aqi)) : '—';
  const borderStyle = observationType === 'station_observation' ? 'solid' : 'dashed';

  return L.divIcon({
    className: 'custom-aqi-marker',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -18],
    html: `<div style="
      width: 38px;
      height: 38px;
      border-radius: 9999px;
      background: ${color};
      color: #ffffff;
      border: ${isSelected ? '3px' : '2px'} ${borderStyle} ${isSelected ? '#F5F3FF' : 'rgba(245,243,255,0.88)'};
      box-shadow: ${isSelected ? '0 0 18px rgba(139, 92, 246, 0.75)' : '0 3px 10px rgba(16, 16, 25, 0.35)'};
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: 'JetBrains Mono', monospace;
      font-weight: 600;
      font-size: 11.5px;
      cursor: pointer;
      transform: ${isSelected ? 'scale(1.15)' : 'scale(1)'};
      transition: transform 150ms ease;
    ">${aqiDisplay}</div>`,
  });
}

function buildPopupHtml(station: StationReading): string {
  const color = getAqiHexColor(station.aqi);
  const aqiDisplay =
    station.aqi !== null && Number.isFinite(station.aqi) ? String(Math.round(station.aqi)) : 'N/A';
  const typeTag =
    station.observationType === 'station_observation'
      ? 'Physical Ground Station'
      : 'Modeled Grid Point (~11–40 km cell)';
  const variationPrefix =
    station.observationType === 'station_observation' ? 'Station Level' : 'Grid Variation';
  const hotspotLabel =
    station.hotspotSeverity === 'severe'
      ? `${variationPrefix}: Severe`
      : station.hotspotSeverity === 'elevated'
        ? `${variationPrefix}: Elevated`
        : station.hotspotSeverity === 'moderate'
          ? `${variationPrefix}: Moderate`
          : 'Baseline';
  const deltaStr =
    station.deltaFromGridMean !== null && station.deltaFromGridMean !== undefined
      ? station.deltaFromGridMean === 0
        ? ' (0 vs grid mean — shared cell value)'
        : ` (${station.deltaFromGridMean > 0 ? `+${station.deltaFromGridMean}` : station.deltaFromGridMean} vs grid mean)`
      : '';

  return `
    <div style="min-width: 245px; font-family: 'Manrope', sans-serif; line-height: 1.4;">
      <div style="font-weight: 700; font-size: 13px; margin-bottom: 2px;">${escapeHtml(station.name)}</div>
      <div style="font-size: 10.5px; opacity: 0.85; margin-bottom: 4px;">${escapeHtml(typeTag)} · <strong style="color: ${color};">${escapeHtml(hotspotLabel)}</strong></div>
      <div style="font-size: 10px; opacity: 0.72; margin-bottom: 6px;">Source: ${escapeHtml(station.source)}</div>
      <div style="font-size: 12px; margin-bottom: 8px;">
        US AQI: <strong style="color: ${color}; font-family: 'JetBrains Mono', monospace;">${aqiDisplay}</strong> · ${escapeHtml(station.category)}${escapeHtml(deltaStr)}
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 3px 10px; font-size: 11px; font-family: 'JetBrains Mono', monospace; border-top: 1px solid rgba(128,128,128,0.2); padding-top: 6px;">
        <span>PM2.5: ${formatMetric(station.pm25)}</span>
        <span>PM10: ${formatMetric(station.pm10)}</span>
        <span>NO₂: ${formatMetric(station.no2)}</span>
        <span>SO₂: ${formatMetric(station.so2)}</span>
        <span>CO: ${formatMetric(station.co)}</span>
        <span>O₃: ${formatMetric(station.o3)}</span>
      </div>
      <div style="margin-top: 6px; font-size: 10px; opacity: 0.72;">
        Updated: ${escapeHtml(formatTimestamp(station.updatedAt))}
      </div>
    </div>
  `;
}

const OSM_PRIMARY_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_PROXY_URL = '/api/map/tiles/{z}/{x}/{y}.png';

export function PollutionMapView({
  centerLat,
  centerLon,
  stations,
  selectedStationId,
  onSelectStation,
  heightClass = 'h-[360px] sm:h-[440px]',
}: PollutionMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, { marker: L.Marker; station: StationReading }>>(new Map());
  const onSelectStationRef = useRef(onSelectStation);
  const lastClickedMarkerIdRef = useRef<string | null>(null);
  const lastCenterKeyRef = useRef<string>('');

  const [tileSourceMode, setTileSourceMode] = useState<'osm' | 'proxy'>('osm');
  const [tileError, setTileError] = useState<boolean>(false);

  onSelectStationRef.current = onSelectStation;

  const attachTileLayer = useCallback((map: L.Map, mode: 'osm' | 'proxy') => {
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    let errorCount = 0;
    let loadedAny = false;

    const url = mode === 'osm' ? OSM_PRIMARY_URL : OSM_PROXY_URL;
    const layer = L.tileLayer(url, {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      minZoom: 2,
    });

    layer.on('tileload', () => {
      loadedAny = true;
      errorCount = 0;
      setTileError(false);
    });

    layer.on('tileerror', () => {
      errorCount += 1;
      if (mode === 'osm' && !loadedAny && errorCount >= 3) {
        setTileSourceMode('proxy');
      } else if (mode === 'proxy' && !loadedAny && errorCount >= 4) {
        setTileError(true);
      }
    });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, []);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const initialLat = Number.isFinite(centerLat) ? centerLat : 28.6139;
    const initialLon = Number.isFinite(centerLon) ? centerLon : 77.209;
    lastCenterKeyRef.current = `${initialLat.toFixed(4)},${initialLon.toFixed(4)}`;

    const map = L.map(container, {
      center: [initialLat, initialLon],
      zoom: 11,
      zoomControl: true,
      scrollWheelZoom: true,
      dragging: true,
      touchZoom: true,
    });

    const markersGroup = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = markersGroup;

    // Ensure Leaflet calculates exact viewport size after CSS/animation layout settles
    const t1 = window.setTimeout(() => map.invalidateSize({ animate: false }), 120);
    const t2 = window.setTimeout(() => map.invalidateSize({ animate: false }), 350);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      resizeObserver.observe(container);
    }

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      resizeObserver?.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      markersByIdRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    attachTileLayer(map, tileSourceMode);
  }, [tileSourceMode, attachTileLayer]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !Number.isFinite(centerLat) || !Number.isFinite(centerLon)) return;
    const nextKey = `${centerLat.toFixed(4)},${centerLon.toFixed(4)}`;
    if (lastCenterKeyRef.current !== nextKey) {
      lastCenterKeyRef.current = nextKey;
      map.setView([centerLat, centerLon], 11, { animate: true });
    }
  }, [centerLat, centerLon]);

  // Rebuild markers only when the station list changes (preserving open popups on selection)
  useEffect(() => {
    const group = markersLayerRef.current;
    const map = mapInstanceRef.current;
    if (!group || !map) return;

    group.clearLayers();
    markersByIdRef.current.clear();

    const validBounds: L.LatLngExpression[] = [];

    for (const station of stations) {
      if (!Number.isFinite(station.latitude) || !Number.isFinite(station.longitude)) continue;
      validBounds.push([station.latitude, station.longitude]);

      // Render translucent modeled grid variation intensity halo for elevated/sensitive+ AQI points
      if (station.aqi !== null && station.aqi >= 101) {
        const haloColor = getAqiHexColor(station.aqi);
        const radiusMeters =
          station.aqi >= 201 ? 1600 : station.aqi >= 151 ? 1400 : 1200;
        L.circle([station.latitude, station.longitude], {
          radius: radiusMeters,
          color: haloColor,
          weight: 1,
          opacity: 0.45,
          fillColor: haloColor,
          fillOpacity: station.aqi >= 201 ? 0.22 : 0.14,
          interactive: false,
        }).addTo(group);
      }

      const isSelected = station.id === selectedStationId;
      const marker = L.marker([station.latitude, station.longitude], {
        icon: createMarkerIcon(station.aqi, isSelected, station.observationType),
        zIndexOffset: isSelected ? 500 : 0,
      });

      marker.bindPopup(buildPopupHtml(station), { maxWidth: 270 });
      marker.on('click', () => {
        lastClickedMarkerIdRef.current = station.id;
        onSelectStationRef.current(station);
      });
      marker.addTo(group);
      markersByIdRef.current.set(station.id, { marker, station });
    }

    if (validBounds.length > 1) {
      map.fitBounds(L.latLngBounds(validBounds), { padding: [36, 36], maxZoom: 12, animate: true });
    }
  }, [stations]);

  // Update selected marker highlight & pan smoothly when chosen from the station list
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    for (const [id, entry] of markersByIdRef.current.entries()) {
      const isSelected = id === selectedStationId;
      entry.marker.setIcon(createMarkerIcon(entry.station.aqi, isSelected, entry.station.observationType));
      entry.marker.setZIndexOffset(isSelected ? 500 : 0);

      if (isSelected && lastClickedMarkerIdRef.current !== id) {
        map.panTo(entry.marker.getLatLng(), { animate: true });
      }
    }
    lastClickedMarkerIdRef.current = null;
  }, [selectedStationId]);

  return (
    <div className={`relative w-full ${heightClass} overflow-hidden rounded-xl border border-[#E2DFF0] dark:border-[#303044]`}>
      <div
        ref={mapContainerRef}
        className="h-full w-full"
        aria-label="Interactive OpenStreetMap Air Quality Station Map"
      />
      {tileError && (
        <div className="absolute right-3 bottom-3 z-[450] flex items-center gap-2 rounded-lg border border-amber-500/40 bg-white/95 px-3 py-1.5 text-xs text-amber-900 shadow-sm dark:bg-[#191927]/95 dark:text-amber-200">
          <span>Map tiles temporarily unavailable.</span>
          <button
            type="button"
            onClick={() => {
              setTileError(false);
              setTileSourceMode('osm');
              if (mapInstanceRef.current) attachTileLayer(mapInstanceRef.current, 'osm');
            }}
            className="font-semibold text-[#7C3AED] underline dark:text-[#A78BFA]"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
