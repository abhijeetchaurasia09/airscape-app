# AIRSCAPE: AI-Powered Urban Air Quality Assistant

AIRSCAPE turns raw atmospheric data into understandable air-quality insights and
practical health guidance for Delhi, Mumbai, Lucknow, Noida and Bengaluru (plus global city search).

**Live demo:** https://ais-pre-hwxk5unqq4l6ehsd4mihvo-811329488559.asia-northeast1.run.app

## Features
- Modeled US AQI with pollutant breakdown (PM2.5, PM10, NO2, SO2, CO, O3)
- Interactive Leaflet map of modeled grid points
- 24-hour AQI history and a 24-hour Random Forest forecast with a 90% interval
- City comparison across all five cities
- Activity guidance (walking, jogging, cycling) from EPA/WHO exposure tiers
- Gemini-powered AI advisor grounded in the selected city's data
- AQI threshold alerts with notification history

## How it works
1. Hourly pollutant and weather data is fetched from the Open-Meteo CAMS model.
2. AQI is computed with 2024 EPA breakpoints. PM2.5 and PM10 use the 12h EPA
   NowCast, O3 and CO use 8-hour rolling means, NO2 and SO2 use 1-hour values,
   and the highest pollutant sub-index becomes the AQI.
3. A custom 28-tree Random Forest model forecasts the next 24 hours with a 90% split-conformal interval.
4. The AI advisor receives the current readings and forecast (times converted
   to IST in code) and answers only from that data.

## Data source and honesty
All values are **modeled atmospheric estimates** (Open-Meteo CAMS, ~11–40 km grid),
not physical sensor readings (unless an optional `WAQI_API_TOKEN` is configured).
Map markers are grid points, not monitoring stations.
Points inside the same grid cell share the same values.

## Tech stack
React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Node.js, Express, SQLite (`better-sqlite3`), Open-Meteo CAMS API, Gemini API (`@google/genai`), Leaflet, Custom TypeScript Random Forest Regressor (`server/ml/randomForest.ts`)

## Limitations
- Modeled data can differ from street-level conditions
- Coarse grid (~11–40 km), so no real neighbourhood-level hotspots
- Forecast is statistical and uncertain (see the 90% interval)
- Not medical advice

## Future scope
- Integrate physical sensors (WAQI / CPCB) and show Observed vs Modeled
- Finer-resolution data and ongoing forecast validation

## Run locally
```bash
npm install
cp .env.example .env
npm run dev
```

For production builds:
```bash
npm run build
npm start
```

Set the environment variables listed in `.env.example` (never commit real keys).
