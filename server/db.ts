import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type { AlertEvent, AlertRule, CitySearchResult } from '../src/types/aqi.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'aqi.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Initialize SQLite schema (designed with standard SQL types for straightforward MySQL migration)
db.exec(`
  CREATE TABLE IF NOT EXISTS cities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    country TEXT NOT NULL,
    admin1 TEXT DEFAULT '',
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    is_preset INTEGER NOT NULL DEFAULT 0,
    UNIQUE(name, country)
  );

  CREATE TABLE IF NOT EXISTS stations (
    id TEXT PRIMARY KEY,
    city_name TEXT NOT NULL,
    station_name TEXT NOT NULL,
    country TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS aqi_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    city_name TEXT NOT NULL,
    station_id TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    aqi REAL,
    pm25 REAL,
    pm10 REAL,
    no2 REAL,
    so2 REAL,
    co REAL,
    o3 REAL,
    temperature_c REAL,
    humidity_pct REAL,
    wind_speed_kmh REAL,
    pressure_hpa REAL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(city_name, station_id, observed_at)
  );

  CREATE INDEX IF NOT EXISTS idx_readings_city_time
    ON aqi_readings (city_name, observed_at DESC);

  CREATE TABLE IF NOT EXISTS alert_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    city TEXT NOT NULL,
    threshold INTEGER NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    label TEXT NOT NULL DEFAULT 'Personal threshold',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS alert_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    city TEXT NOT NULL,
    alert_type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'warning',
    message TEXT NOT NULL,
    aqi_value REAL,
    threshold_value REAL,
    data_source_kind TEXT NOT NULL DEFAULT 'modeled_estimate',
    acknowledged INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_alert_events_city_time
    ON alert_events (city, created_at DESC);
`);

export interface PresetStationSeed {
  id: string;
  city: string;
  stationName: string;
  country: string;
  latitude: number;
  longitude: number;
}

export const PRESET_CITIES: CitySearchResult[] = [
  { name: 'Delhi', country: 'India', admin1: 'National Capital Territory', latitude: 28.6139, longitude: 77.2090, isPreset: true },
  { name: 'Mumbai', country: 'India', admin1: 'Maharashtra', latitude: 19.0760, longitude: 72.8777, isPreset: true },
  { name: 'Lucknow', country: 'India', admin1: 'Uttar Pradesh', latitude: 26.8467, longitude: 80.9462, isPreset: true },
  { name: 'Noida', country: 'India', admin1: 'Uttar Pradesh', latitude: 28.5355, longitude: 77.3910, isPreset: true },
  { name: 'Bengaluru', country: 'India', admin1: 'Karnataka', latitude: 12.9716, longitude: 77.5946, isPreset: true },
  { name: 'Kolkata', country: 'India', admin1: 'West Bengal', latitude: 22.5726, longitude: 88.3639, isPreset: true },
  { name: 'Hyderabad', country: 'India', admin1: 'Telangana', latitude: 17.3850, longitude: 78.4867, isPreset: true },
  { name: 'Chennai', country: 'India', admin1: 'Tamil Nadu', latitude: 13.0827, longitude: 80.2707, isPreset: true },
  { name: 'London', country: 'United Kingdom', admin1: 'Greater London', latitude: 51.5072, longitude: -0.1276, isPreset: true },
  { name: 'Tokyo', country: 'Japan', admin1: 'Tokyo', latitude: 35.6762, longitude: 139.6503, isPreset: true },
];

export const PRESET_STATIONS: Record<string, PresetStationSeed[]> = {
  Delhi: [
    { id: 'delhi-ito', city: 'Delhi', stationName: 'ITO area grid point (modeled)', country: 'India', latitude: 28.6289, longitude: 77.2410 },
    { id: 'delhi-anand-vihar', city: 'Delhi', stationName: 'Anand Vihar area grid point (modeled)', country: 'India', latitude: 28.6469, longitude: 77.3160 },
    { id: 'delhi-rk-puram', city: 'Delhi', stationName: 'RK Puram area grid point (modeled)', country: 'India', latitude: 28.5633, longitude: 77.1869 },
    { id: 'delhi-punjabi-bagh', city: 'Delhi', stationName: 'Punjabi Bagh area grid point (modeled)', country: 'India', latitude: 28.6683, longitude: 77.1167 },
    { id: 'delhi-dwarka', city: 'Delhi', stationName: 'Dwarka Sector 8 grid point (modeled)', country: 'India', latitude: 28.5710, longitude: 77.0719 },
    { id: 'delhi-rohini', city: 'Delhi', stationName: 'Rohini North grid point (modeled)', country: 'India', latitude: 28.7325, longitude: 77.1199 },
  ],
  Mumbai: [
    { id: 'mumbai-bkc', city: 'Mumbai', stationName: 'Bandra Kurla Complex grid point (modeled)', country: 'India', latitude: 19.0653, longitude: 72.8682 },
    { id: 'mumbai-colaba', city: 'Mumbai', stationName: 'Colaba Coastal grid point (modeled)', country: 'India', latitude: 18.9067, longitude: 72.8147 },
    { id: 'mumbai-worli', city: 'Mumbai', stationName: 'Worli Seaface grid point (modeled)', country: 'India', latitude: 19.0176, longitude: 72.8162 },
    { id: 'mumbai-powai', city: 'Mumbai', stationName: 'Powai Lake grid point (modeled)', country: 'India', latitude: 19.1176, longitude: 72.9060 },
    { id: 'mumbai-andheri', city: 'Mumbai', stationName: 'Andheri West grid point (modeled)', country: 'India', latitude: 19.1136, longitude: 72.8397 },
  ],
  Lucknow: [
    { id: 'lucknow-lalbagh', city: 'Lucknow', stationName: 'Lalbagh Central grid point (modeled)', country: 'India', latitude: 26.8454, longitude: 80.9395 },
    { id: 'lucknow-gomti', city: 'Lucknow', stationName: 'Gomti Nagar East grid point (modeled)', country: 'India', latitude: 26.8505, longitude: 81.0014 },
    { id: 'lucknow-talkatora', city: 'Lucknow', stationName: 'Talkatora area grid point (modeled)', country: 'India', latitude: 26.8350, longitude: 80.8920 },
    { id: 'lucknow-aliganj', city: 'Lucknow', stationName: 'Aliganj North grid point (modeled)', country: 'India', latitude: 26.8925, longitude: 80.9410 },
  ],
  Noida: [
    { id: 'noida-sec62', city: 'Noida', stationName: 'Sector 62 area grid point (modeled)', country: 'India', latitude: 28.6279, longitude: 77.3649 },
    { id: 'noida-sec125', city: 'Noida', stationName: 'Sector 125 area grid point (modeled)', country: 'India', latitude: 28.5446, longitude: 77.3324 },
    { id: 'noida-sec1', city: 'Noida', stationName: 'Sector 1 Central grid point (modeled)', country: 'India', latitude: 28.5898, longitude: 77.3106 },
    { id: 'noida-kp3', city: 'Noida', stationName: 'Knowledge Park grid point (modeled)', country: 'India', latitude: 28.4744, longitude: 77.4820 },
  ],
  Bengaluru: [
    { id: 'blr-btm', city: 'Bengaluru', stationName: 'BTM Layout grid point (modeled)', country: 'India', latitude: 12.9166, longitude: 77.6101 },
    { id: 'blr-hebbal', city: 'Bengaluru', stationName: 'Hebbal North grid point (modeled)', country: 'India', latitude: 13.0354, longitude: 77.5988 },
    { id: 'blr-whitefield', city: 'Bengaluru', stationName: 'Whitefield area grid point (modeled)', country: 'India', latitude: 12.9698, longitude: 77.7500 },
    { id: 'blr-jayanagar', city: 'Bengaluru', stationName: 'Jayanagar area grid point (modeled)', country: 'India', latitude: 12.9250, longitude: 77.5938 },
    { id: 'blr-peenya', city: 'Bengaluru', stationName: 'Peenya West grid point (modeled)', country: 'India', latitude: 13.0285, longitude: 77.5197 },
  ],
};

// Seed cities, stations, and default alert threshold if empty
const insertCity = db.prepare(`
  INSERT OR IGNORE INTO cities (name, country, admin1, latitude, longitude, is_preset)
  VALUES (@name, @country, @admin1, @latitude, @longitude, 1)
`);

const insertStation = db.prepare(`
  INSERT OR REPLACE INTO stations (id, city_name, station_name, country, latitude, longitude)
  VALUES (@id, @city, @stationName, @country, @latitude, @longitude)
`);

db.transaction(() => {
  for (const city of PRESET_CITIES) {
    insertCity.run({
      name: city.name,
      country: city.country,
      admin1: city.admin1 ?? '',
      latitude: city.latitude,
      longitude: city.longitude,
    });
  }
  for (const list of Object.values(PRESET_STATIONS)) {
    for (const station of list) {
      insertStation.run(station);
    }
  }
  const existingAlerts = db.prepare('SELECT COUNT(*) as cnt FROM alert_rules').get() as { cnt: number };
  if (existingAlerts.cnt === 0) {
    db.prepare(
      'INSERT INTO alert_rules (city, threshold, enabled, label) VALUES (?, ?, 1, ?)'
    ).run('Delhi', 150, 'Unhealthy Outdoor Air Alert');
  }
})();

export interface ReadingRowInput {
  cityName: string;
  stationId: string;
  observedAt: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  o3: number | null;
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedKmh: number | null;
  pressureHpa: number | null;
  source: string;
}

const upsertReadingStmt = db.prepare(`
  INSERT INTO aqi_readings (
    city_name, station_id, observed_at, aqi, pm25, pm10, no2, so2, co, o3,
    temperature_c, humidity_pct, wind_speed_kmh, pressure_hpa, source
  ) VALUES (
    @cityName, @stationId, @observedAt, @aqi, @pm25, @pm10, @no2, @so2, @co, @o3,
    @temperatureC, @humidityPct, @windSpeedKmh, @pressureHpa, @source
  )
  ON CONFLICT(city_name, station_id, observed_at) DO UPDATE SET
    aqi = excluded.aqi,
    pm25 = excluded.pm25,
    pm10 = excluded.pm10,
    no2 = excluded.no2,
    so2 = excluded.so2,
    co = excluded.co,
    o3 = excluded.o3,
    temperature_c = excluded.temperature_c,
    humidity_pct = excluded.humidity_pct,
    wind_speed_kmh = excluded.wind_speed_kmh,
    pressure_hpa = excluded.pressure_hpa,
    source = excluded.source
`);

export function saveReadingsBatch(rows: ReadingRowInput[]): void {
  if (rows.length === 0) return;
  db.transaction((items: ReadingRowInput[]) => {
    for (const row of items) {
      upsertReadingStmt.run(row);
    }
  })(rows);
}

export interface StoredReadingRow {
  city_name: string;
  station_id: string;
  observed_at: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  o3: number | null;
  temperature_c: number | null;
  humidity_pct: number | null;
  wind_speed_kmh: number | null;
  pressure_hpa: number | null;
  source: string;
}

export function getHistoricalReadings(cityName: string, limit = 720): StoredReadingRow[] {
  const rows = db
    .prepare(
      `SELECT city_name, station_id, observed_at, aqi, pm25, pm10, no2, so2, co, o3,
              temperature_c, humidity_pct, wind_speed_kmh, pressure_hpa, source
       FROM aqi_readings
       WHERE LOWER(city_name) = LOWER(?) AND station_id = 'primary'
       ORDER BY observed_at DESC
       LIMIT ?`
    )
    .all(cityName, limit) as StoredReadingRow[];
  return rows.reverse();
}

export function getAlertRules(): AlertRule[] {
  const rows = db
    .prepare(
      `SELECT id, city, threshold, enabled, label, created_at
       FROM alert_rules
       ORDER BY id DESC`
    )
    .all() as Array<{
    id: number;
    city: string;
    threshold: number;
    enabled: number;
    label: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    city: r.city,
    threshold: r.threshold,
    enabled: Boolean(r.enabled),
    label: r.label,
    createdAt: r.created_at,
  }));
}

export function createAlertRule(city: string, threshold: number, label: string): AlertRule {
  const info = db
    .prepare('INSERT INTO alert_rules (city, threshold, enabled, label) VALUES (?, ?, 1, ?)')
    .run(city.trim(), Math.round(threshold), label.trim() || 'AQI Alert Threshold');

  const row = db
    .prepare('SELECT id, city, threshold, enabled, label, created_at FROM alert_rules WHERE id = ?')
    .get(info.lastInsertRowid) as {
    id: number;
    city: string;
    threshold: number;
    enabled: number;
    label: string;
    created_at: string;
  };

  return {
    id: row.id,
    city: row.city,
    threshold: row.threshold,
    enabled: Boolean(row.enabled),
    label: row.label,
    createdAt: row.created_at,
  };
}

export function toggleAlertRule(id: number, enabled: boolean): void {
  db.prepare('UPDATE alert_rules SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
}

export function deleteAlertRule(id: number): void {
  db.prepare('DELETE FROM alert_rules WHERE id = ?').run(id);
}

function stripAlertPrefix(msg: string): string {
  return msg.replace(/^\[(?:Modeled CAMS Estimate|Live Ground Station|Modeled Forecast Estimate)\]\s*/i, '');
}

export function recordAlertEventIfNew(params: {
  city: string;
  alertType: AlertEvent['alertType'];
  severity: AlertEvent['severity'];
  message: string;
  aqiValue: number | null;
  thresholdValue: number | null;
  dataSourceKind: AlertEvent['dataSourceKind'];
  cooldownMinutes?: number;
}): AlertEvent | null {
  const cooldown = params.cooldownMinutes ?? 120;
  const cleanMsg = stripAlertPrefix(params.message);
  const recent = db
    .prepare(
      `SELECT id FROM alert_events
       WHERE LOWER(city) = LOWER(?)
         AND alert_type = ?
         AND datetime(created_at) >= datetime('now', ?)
       LIMIT 1`
    )
    .get(params.city.trim(), params.alertType, `-${cooldown} minutes`) as { id: number } | undefined;

  if (recent) return null;

  const info = db
    .prepare(
      `INSERT INTO alert_events (city, alert_type, severity, message, aqi_value, threshold_value, data_source_kind)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.city.trim(),
      params.alertType,
      params.severity,
      cleanMsg,
      params.aqiValue,
      params.thresholdValue,
      params.dataSourceKind
    );

  const row = db
    .prepare(
      `SELECT id, city, alert_type, severity, message, aqi_value, threshold_value, data_source_kind, acknowledged, created_at
       FROM alert_events WHERE id = ?`
    )
    .get(info.lastInsertRowid) as {
    id: number;
    city: string;
    alert_type: AlertEvent['alertType'];
    severity: AlertEvent['severity'];
    message: string;
    aqi_value: number | null;
    threshold_value: number | null;
    data_source_kind: AlertEvent['dataSourceKind'];
    acknowledged: number;
    created_at: string;
  };

  return {
    id: row.id,
    city: row.city,
    alertType: row.alert_type,
    severity: row.severity,
    message: stripAlertPrefix(row.message),
    aqiValue: row.aqi_value,
    thresholdValue: row.threshold_value,
    dataSourceKind: row.data_source_kind,
    acknowledged: Boolean(row.acknowledged),
    createdAt: row.created_at,
  };
}

export function getAlertEvents(limit = 40): AlertEvent[] {
  const rows = db
    .prepare(
      `SELECT id, city, alert_type, severity, message, aqi_value, threshold_value, data_source_kind, acknowledged, created_at
       FROM alert_events
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    id: number;
    city: string;
    alert_type: AlertEvent['alertType'];
    severity: AlertEvent['severity'];
    message: string;
    aqi_value: number | null;
    threshold_value: number | null;
    data_source_kind: AlertEvent['dataSourceKind'];
    acknowledged: number;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    city: row.city,
    alertType: row.alert_type,
    severity: row.severity,
    message: stripAlertPrefix(row.message),
    aqiValue: row.aqi_value,
    thresholdValue: row.threshold_value,
    dataSourceKind: row.data_source_kind,
    acknowledged: Boolean(row.acknowledged),
    createdAt: row.created_at,
  }));
}

export function acknowledgeAlertEvent(id: number): void {
  db.prepare('UPDATE alert_events SET acknowledged = 1 WHERE id = ?').run(id);
}

export function clearAlertEvents(): void {
  db.prepare('DELETE FROM alert_events').run();
}
