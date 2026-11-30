import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  acknowledgeAlertEvent,
  clearAlertEvents,
  createAlertRule,
  deleteAlertRule,
  getAlertEvents,
  getAlertRules,
  toggleAlertRule,
} from './server/db.ts';
import {
  CityNotFoundError,
  evaluateCityAlerts,
  getCityAnalytics,
  getCityPrediction,
  getLiveCityAirQuality,
  getMultiCityComparison,
  searchCities,
} from './server/services/airQualityService.ts';
import { askAirQualityAssistant } from './server/services/geminiService.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

// Simple bounded LRU cache for fallback standard OpenStreetMap tiles
const tileCache = new Map<string, { data: Buffer; contentType: string; expiresAt: number }>();
const MAX_TILE_CACHE = 400;

function isValidCoordinates(lat?: number, lon?: number): boolean {
  if (lat !== undefined && (Number.isNaN(lat) || lat < -90 || lat > 90)) return false;
  if (lon !== undefined && (Number.isNaN(lon) || lon < -180 || lon > 180)) return false;
  return true;
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'Urban Air Quality Assistant API',
    timestamp: new Date().toISOString(),
  });
});

// Fallback standard OpenStreetMap tile proxy (used only if browser blocks direct OSM tile requests)
app.get('/api/map/tiles/:z/:x/:y.png', async (req: Request, res: Response) => {
  const z = Number(req.params.z);
  const x = Number(req.params.x);
  const y = Number(req.params.y);

  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < 0 ||
    z > 19 ||
    x < 0 ||
    y < 0 ||
    x >= Math.pow(2, z) ||
    y >= Math.pow(2, z)
  ) {
    res.status(400).send('Invalid tile coordinates');
    return;
  }

  const key = `${z}/${x}/${y}`;
  const cached = tileCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(cached.data);
    return;
  }

  try {
    const upstream = await fetch(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`, {
      headers: {
        'User-Agent': 'AirscapeUrbanAirQuality/1.0 (+https://openstreetmap.org)',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      res.status(upstream.status).send('Upstream tile error');
      return;
    }
    const contentType = upstream.headers.get('content-type') || 'image/png';
    const arrayBuffer = await upstream.arrayBuffer();
    const buf = Buffer.from(arrayBuffer);

    if (tileCache.size >= MAX_TILE_CACHE) {
      const oldestKey = tileCache.keys().next().value;
      if (oldestKey) tileCache.delete(oldestKey);
    }
    tileCache.set(key, {
      data: buf,
      contentType,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    });

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.status(502).send('Unable to load map tile');
  }
});

// City search endpoint (preset Indian/global cities + Open-Meteo Geocoding)
app.get('/api/cities/search', async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const results = await searchCities(q);
    res.json({ results });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'City search failed' });
  }
});

// Live AQI + pollutants + weather + analysis + nearby stations
app.get('/api/aqi/current', async (req: Request, res: Response) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const lat = typeof req.query.lat === 'string' ? Number(req.query.lat) : undefined;
    const lon = typeof req.query.lon === 'string' ? Number(req.query.lon) : undefined;

    if (!isValidCoordinates(lat, lon)) {
      res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
      return;
    }

    const data = await getLiveCityAirQuality(city, lat, lon);
    res.json(data);
  } catch (err) {
    if (err instanceof CityNotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    res.status(502).json({ error: (err as Error).message || 'Failed to retrieve live air quality data' });
  }
});

// Spatial monitoring stations endpoint for map
app.get('/api/aqi/stations', async (req: Request, res: Response) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city : 'Delhi';
    const lat = typeof req.query.lat === 'string' ? Number(req.query.lat) : undefined;
    const lon = typeof req.query.lon === 'string' ? Number(req.query.lon) : undefined;

    if (!isValidCoordinates(lat, lon)) {
      res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
      return;
    }

    const data = await getLiveCityAirQuality(city, lat, lon);
    res.json({
      city: data.city,
      country: data.country,
      center: { latitude: data.latitude, longitude: data.longitude },
      stations: data.nearbyStations,
      isDemo: data.isDemo,
      source: data.source,
    });
  } catch (err) {
    if (err instanceof CityNotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    res.status(502).json({ error: (err as Error).message || 'Failed to load station network' });
  }
});

// Random Forest 24-hour AQI prediction endpoint
app.get('/api/aqi/predict', async (req: Request, res: Response) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city : 'Delhi';
    const lat = typeof req.query.lat === 'string' ? Number(req.query.lat) : undefined;
    const lon = typeof req.query.lon === 'string' ? Number(req.query.lon) : undefined;

    if (!isValidCoordinates(lat, lon)) {
      res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
      return;
    }

    const prediction = await getCityPrediction(city, lat, lon);
    res.json(prediction);
  } catch (err) {
    if (err instanceof CityNotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: (err as Error).message || 'Prediction generation failed' });
  }
});

// Historical Analytics endpoint
app.get('/api/aqi/analytics', async (req: Request, res: Response) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city : 'Delhi';
    const compareCity = typeof req.query.compareCity === 'string' ? req.query.compareCity : undefined;
    const rangeParam = req.query.range;
    const granParam = req.query.granularity;

    const range: '7d' | '14d' | '30d' =
      rangeParam === '14d' || rangeParam === '30d' ? rangeParam : '7d';
    const granularity: 'daily' | 'weekly' | 'monthly' =
      granParam === 'weekly' || granParam === 'monthly' ? granParam : 'daily';

    const analytics = await getCityAnalytics(city, range, granularity, compareCity);
    res.json(analytics);
  } catch (err) {
    if (err instanceof CityNotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    res.status(502).json({ error: (err as Error).message || 'Historical analytics fetch failed' });
  }
});

// Multi-city comparative benchmark endpoint (Delhi, Mumbai, Lucknow, Noida, Bengaluru)
app.get('/api/aqi/compare', async (_req: Request, res: Response) => {
  try {
    const comparison = await getMultiCityComparison();
    res.json(comparison);
  } catch (err) {
    res.status(502).json({ error: (err as Error).message || 'Multi-city comparison failed' });
  }
});

// Threshold Alerts CRUD
app.get('/api/alerts', (_req: Request, res: Response) => {
  try {
    res.json({ alerts: getAlertRules() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/alerts', (req: Request, res: Response) => {
  try {
    const { city, threshold, label } = req.body ?? {};
    if (typeof city !== 'string' || !city.trim()) {
      res.status(400).json({ error: 'City name is required.' });
      return;
    }
    const numThreshold = Number(threshold);
    if (!Number.isFinite(numThreshold) || numThreshold < 20 || numThreshold > 500) {
      res.status(400).json({ error: 'Threshold must be a number between 20 and 500.' });
      return;
    }
    const created = createAlertRule(city, numThreshold, typeof label === 'string' ? label : 'AQI Alert');
    res.status(201).json({ alert: created });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Smart Alert Evaluation & Notification History (registered before /api/alerts/:id)
app.get('/api/alerts/history', (_req: Request, res: Response) => {
  try {
    res.json({ events: getAlertEvents(40) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/alerts/evaluate', async (req: Request, res: Response) => {
  try {
    const { city, lat, lon } = req.body ?? {};
    const cityName = typeof city === 'string' && city.trim() ? city.trim() : 'Delhi';
    const numLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : undefined;
    const numLon = typeof lon === 'number' && Number.isFinite(lon) ? lon : undefined;
    if (!isValidCoordinates(numLat, numLon)) {
      res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
      return;
    }
    const result = await evaluateCityAlerts(cityName, numLat, numLon);
    res.json(result);
  } catch (err) {
    if (err instanceof CityNotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    res.status(502).json({ error: (err as Error).message || 'Alert evaluation failed' });
  }
});

app.post('/api/alerts/history/:id/ack', (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid alert event ID.' });
      return;
    }
    acknowledgeAlertEvent(id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.delete('/api/alerts/history', (_req: Request, res: Response) => {
  try {
    clearAlertEvents();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.patch('/api/alerts/:id', (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid alert ID.' });
      return;
    }
    const enabled = Boolean(req.body?.enabled);
    toggleAlertRule(id, enabled);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.delete('/api/alerts/:id', (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid alert ID.' });
      return;
    }
    deleteAlertRule(id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Gemini AI Air Quality Assistant endpoint
app.post('/api/assistant/chat', async (req: Request, res: Response) => {
  try {
    const { message, history, city, lat, lon } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    const safeHistory = Array.isArray(history)
      ? history.filter(
          (item): item is { role: 'user' | 'assistant'; content: string } =>
            Boolean(item) &&
            (item.role === 'user' || item.role === 'assistant') &&
            typeof item.content === 'string'
        )
      : [];

    const cityName = typeof city === 'string' && city.trim() ? city.trim() : 'Delhi';
    const numLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : undefined;
    const numLon = typeof lon === 'number' && Number.isFinite(lon) ? lon : undefined;

    const [liveData, prediction] = await Promise.all([
      getLiveCityAirQuality(cityName, numLat, numLon),
      getCityPrediction(cityName, numLat, numLon).catch(() => null),
    ]);

    const reply = await askAirQualityAssistant({
      message: message.trim(),
      history: safeHistory,
      liveData,
      prediction,
    });

    res.json({
      reply,
      groundedCity: liveData.city,
      groundedAqi: liveData.aqi,
      updatedAt: liveData.updatedAt,
    });
  } catch (err) {
    const errMsg = (err as Error).message || 'Gemini assistant failed';
    const isKeyError =
      errMsg.includes('API_KEY') ||
      errMsg.includes('PERMISSION_DENIED') ||
      errMsg.includes('GEMINI_API_KEY');
    const isTransient =
      errMsg.includes('high demand') ||
      errMsg.includes('503') ||
      errMsg.includes('UNAVAILABLE') ||
      errMsg.includes('timed out');
    res.status(isKeyError || isTransient ? 503 : 500).json({
      error: isKeyError
        ? 'Gemini API key is unavailable or invalid. Check your Settings > Secrets configuration.'
        : errMsg,
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Urban Air Quality Assistant listening on http://localhost:${PORT}`);
  });
}

startServer();
