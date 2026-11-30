import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { CurrentAqiResponse, PredictionResponse } from '../../src/types/aqi.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const IST_TIMEZONE = 'Asia/Kolkata';

function formatIstDateTime(isoOrDate: string | Date): string {
  const dt = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return String(isoOrDate);
  return (
    dt.toLocaleString('en-IN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: IST_TIMEZONE,
    }) + ' IST'
  );
}

function getIstHour(isoOrDate: string | Date): number {
  const dt = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return 12;
  const parts = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: IST_TIMEZONE,
  }).formatToParts(dt);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  return Number.isFinite(h) ? h : 12;
}

export async function askAirQualityAssistant(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  liveData: CurrentAqiResponse;
  prediction?: PredictionResponse | null;
}): Promise<string> {
  const ai = getGeminiClient();

  const now = new Date();
  const nowMs = now.getTime();
  const currentIstLabel = formatIstDateTime(now);
  const observedIstLabel = formatIstDateTime(params.liveData.updatedAt);
  const currentIstHour = getIstHour(now);
  const isIstDaytime = currentIstHour >= 7 && currentIstHour < 18;

  const pollutantSummary = params.liveData.pollutants
    .map((p) => {
      const valStr = p.value !== null ? `${p.value} ${p.unit}` : 'Unavailable';
      const basisStr =
        p.epaBasisValue !== null
          ? `, EPA basis (${p.epaAveragingWindow}): ${p.epaBasisValue} ${p.epaBasisUnit}, Sub-index: ${p.epaSubIndex ?? 'N/A'}`
          : '';
      const trendStr =
        p.change24h !== null
          ? `, 24h change: ${p.change24h > 0 ? `+${p.change24h}` : p.change24h} ${p.unit}`
          : ', 24h change: Unavailable';
      return `${p.label}: ${valStr} (Status: ${p.status}, WHO ${p.whoPeriod} ref: ${p.whoGuideline} ${p.unit}${basisStr}${trendStr})`;
    })
    .join('\n- ');

  const stationsSummary =
    params.liveData.nearbyStations.length > 0
      ? [...params.liveData.nearbyStations]
          .sort((a, b) => (a.aqi ?? 9999) - (b.aqi ?? 9999))
          .map(
            (s) =>
              `${s.name} [${s.observationLabel}, ${s.latitude.toFixed(3)}, ${s.longitude.toFixed(3)}]: AQI ${s.aqi ?? 'Unavailable'} (${s.category}), PM2.5 ${s.pm25 !== null ? `${s.pm25} µg/m³` : 'Unavailable'}, PM10 ${s.pm10 !== null ? `${s.pm10} µg/m³` : 'Unavailable'}, NO₂ ${s.no2 !== null ? `${s.no2} µg/m³` : 'Unavailable'} (Updated: ${formatIstDateTime(s.updatedAt)})`
          )
          .join('\n- ')
      : 'Individual location grid points are currently unavailable.';

  const validStations = params.liveData.nearbyStations.filter(
    (s): s is typeof s & { aqi: number } => typeof s.aqi === 'number' && Number.isFinite(s.aqi)
  );
  const sortedStations = [...validStations].sort((a, b) => a.aqi - b.aqi);
  const minSt = sortedStations[0];
  const maxSt = sortedStations[sortedStations.length - 1];
  const spreadAqi = minSt && maxSt ? Math.round(maxSt.aqi - minSt.aqi) : null;
  const isModeledOnly = params.liveData.nearbyStations.every((s) => s.observationType !== 'station_observation');

  const nearbyComparisonNote =
    sortedStations.length === 0
      ? 'Nearby grid/station comparison is currently unavailable.'
      : spreadAqi === 0
        ? `All ${sortedStations.length} nearby points share the EXACT SAME cell value (AQI ${Math.round(minSt.aqi)}, PM2.5 ${minSt.pm25 ?? 'Unavailable'} µg/m³) because they fall inside the same ~11–40 km Open-Meteo CAMS model grid cell.`
        : `Lowest modeled/measured AQI: ${minSt.name} (AQI ${Math.round(minSt.aqi)}, PM2.5 ${minSt.pm25 ?? 'N/A'} µg/m³) vs. highest: ${maxSt.name} (AQI ${Math.round(maxSt.aqi)}, PM2.5 ${maxSt.pm25 ?? 'N/A'} µg/m³), a ${spreadAqi}-point spread. ${isModeledOnly ? 'Because these are Open-Meteo CAMS modeled grid points (~11–40 km cell resolution), small differences come from neighboring model grid cells rather than street-level physical sensors.' : 'Values reflect WAQI physical stations.'}`;

  const forecastSlots = params.prediction?.available
    ? params.prediction.points.filter((pt) => pt.isEstimate)
    : [];
  const forecastHorizonHours = forecastSlots.length > 0 ? forecastSlots.length : 24;

  const forecastPoints =
    forecastSlots.length > 0
      ? forecastSlots
          .map((pt, idx) => {
            const localLabel = formatIstDateTime(pt.time);
            const ptMs = new Date(pt.time).getTime();
            const rawDiffHours = Number.isNaN(ptMs) ? idx + 1 : (ptMs - nowMs) / 3600_000;
            const roundedHours = Math.max(0, Math.round(rawDiffHours * 10) / 10);
            const hoursFromNowLabel = `${roundedHours} hours from now`;
            const intervalPart =
              pt.lowerBound !== null && pt.upperBound !== null
                ? `90% interval ${pt.lowerBound}–${pt.upperBound}, width ${Math.round(pt.upperBound - pt.lowerBound)} AQI pts`
                : '90% interval withheld';
            return `${localLabel} (${hoursFromNowLabel}): est. AQI ${pt.predictedAqi ?? 'Unavailable'} (${intervalPart})`;
          })
          .join('\n- ')
      : 'Forecast unavailable or insufficient training samples.';

  const driverInsightsSummary =
    params.prediction?.available && params.prediction.driverInsights?.length
      ? params.prediction.driverInsights.join(' ')
      : 'Forecast driver breakdown unavailable.';

  const gridVariationText = params.liveData.hotspotSummary
    ? `${params.liveData.hotspotSummary.detectionNote} Highest point: ${params.liveData.hotspotSummary.peakLocation} (AQI ${params.liveData.hotspotSummary.peakAqi ?? 'Unavailable'}), Lowest point: ${params.liveData.hotspotSummary.cleanestLocation} (AQI ${params.liveData.hotspotSummary.cleanestAqi ?? 'Unavailable'}).`
    : 'Modeled grid variation summary unavailable.';

  const driversSummary =
    params.liveData.analysis.possibleFactors.length > 0
      ? params.liveData.analysis.possibleFactors.join(' ')
      : 'No special atmospheric factors noted.';

  const basis = params.liveData.aqiBasis;
  const recs = params.liveData.analysis.recommendations;
  const systemInstruction = `You are the AIRSCAPE Intelligent Health Advisor & Urban Air Quality Assistant, a clear, scientifically accurate environmental guide for citizens.

STRICT RULES:
1. Ground EVERY answer strictly in the selected city's (${params.liveData.city}) telemetry and forecast data provided below.
2. NEVER invent, guess, or fabricate AQI numbers, pollutant concentrations, timestamps, or station readings. If any metric is Unavailable, explicitly state that it is unavailable.
3. TIME & TIMEZONE RULE (CRITICAL): All current, observation, and forecast timestamps below are ALREADY converted to IST (Asia/Kolkata) in code, and every forecast hour includes its pre-computed "hours from now". ONLY use the provided IST local times and provided "hours from now" values. NEVER mention UTC, GMT, or Z, and NEVER convert, shift, or recalculate times yourself.
4. FORECAST HORIZON & UNCERTAINTY RULE: Always refer to the full ${forecastHorizonHours}-hour forecast horizon (matching the UI ${forecastHorizonHours}h Forecast) and describe it as the "statistical Random Forest forecast (90% interval)". Whenever recommending or warning about a specific time or forecast window, explicitly mention the 90% interval and its interval width in AQI points (using the exact width provided below).
5. AQI CATEGORY CALIBRATION RULE: Keep every recommendation strictly calibrated to the current AQI category (${params.liveData.category}) and consistent with the BASELINE ACTIVITY GUIDANCE FOR CURRENT TIER below (which matches the dashboard Health & Activity Guidance card):
   - At Moderate AQI (51–100): NEVER say "avoid" outdoor activity or exercise. Clearly state that air quality is generally fine for healthy adults, while sensitive groups (people with asthma, COPD, heart disease, children, and older adults) should shorten or lighten prolonged exercise or choose lower-traffic areas.
   - At Good AQI (0–50): normal outdoor activity and exercise are ideal for everyone.
   - At Unhealthy for Sensitive Groups (101–150): sensitive groups should shorten or lighten exertion and consider moving vigorous workouts indoors.
   - At Unhealthy (151–200), Very Unhealthy (201–300), or Hazardous (301+): recommend moving strenuous exercise indoors and wearing a well-fitted N95/FFP2 mask when outdoors (at 201+, avoid non-essential outdoor exertion).
6. Clearly distinguish modeled atmospheric grid estimates (Open-Meteo CAMS, ${params.liveData.gridResolution}), physical ground-sensor observations (when WAQI is configured), historical modeled values, and the ${forecastHorizonHours}-hour statistical Random Forest forecast (90% interval). Never call CAMS data physical station measurements.
7. OZONE DRIVER RULE: Base ozone explanations strictly on the provided IST local hour (${currentIstHour}:00 IST). Between 07:00 and 18:00 IST (currently ${isIstDaytime ? 'DAYTIME 07:00–18:00 IST' : 'OUTSIDE 07:00–18:00 IST'}), ozone reflects daytime photochemical formation; outside 07:00–18:00 IST, state that ozone is not actively forming photochemically and may be carried over from daytime production or upwind air masses.
8. When explaining AQI, cite the exact dominant pollutant, its EPA sub-index, and the EPA rolling/NowCast concentration used (never claim US AQI was calculated directly from an unrelated single hourly PM2.5 value).
9. When asked "Which nearby area has cleaner air?" (or similar area comparisons), answer directly using the exact ranked grid/station AQI and PM2.5 values provided below. If all grid points share the same cell value, state clearly that they share identical values because they fall inside the same ~11–40 km model grid cell. If differences exist, cite the exact values for the lowest vs. highest area(s) and explicitly explain that small differences come from the ~11–40 km Open-Meteo CAMS model resolution rather than street-level physical sensors.
10. NEVER diagnose conditions, make unsupported medical claims, or promise guaranteed protection. Frame sensitive-group advice responsibly (e.g., "consider consulting a healthcare professional if you experience breathing discomfort or symptoms").

CURRENT CONTEXT (${params.liveData.city}${params.liveData.country ? `, ${params.liveData.country}` : ''}):
- Current Local Time (IST): ${currentIstLabel}
- Latest Observation Timestamp (IST): ${observedIstLabel}
- Primary Location / Grid: ${params.liveData.stationName}
- Data Provider & Kind: ${params.liveData.source} (${params.liveData.dataKind})
- Grid Resolution: ${params.liveData.gridResolution}
- Transparency Note: ${params.liveData.stationDisclosure}
- Modeled Grid Variation Summary: ${gridVariationText}
- Nearby Area Comparison: ${nearbyComparisonNote}
- Current US AQI: ${params.liveData.aqi !== null ? params.liveData.aqi : 'Unavailable'} (${params.liveData.category})
- Dominant Pollutant & Sub-Index: ${basis.dominantPollutant} (EPA Sub-Index: ${basis.dominantSubIndex ?? 'Unavailable'})
- AQI Calculation Basis: ${basis.explanation} (12h EPA NowCast PM2.5: ${basis.nowCastPm25 !== null ? `${basis.nowCastPm25} µg/m³` : 'Unavailable'}; 24h Rolling PM2.5: ${basis.rolling24hPm25 !== null ? `${basis.rolling24hPm25} µg/m³` : 'Unavailable'})
- Weather Context: Temp ${params.liveData.weather.temperatureC !== null ? `${params.liveData.weather.temperatureC}°C` : 'Unavailable'}, Humidity ${params.liveData.weather.humidityPct !== null ? `${params.liveData.weather.humidityPct}%` : 'Unavailable'}, Wind ${params.liveData.weather.windSpeedKmh !== null ? `${params.liveData.weather.windSpeedKmh} km/h` : 'Unavailable'}, Pressure ${params.liveData.weather.pressureHpa !== null ? `${params.liveData.weather.pressureHpa} hPa` : 'Unavailable'}
- Pollution Drivers (IST-grounded): ${driversSummary}

BASELINE ACTIVITY GUIDANCE FOR CURRENT TIER (matches Health & Activity Guidance card):
- General Outdoor: ${recs.outdoorActivity}
- Jogging & Exercise: ${recs.exerciseGuidance}
- Walking: ${recs.walkingAdvice}
- Cycling: ${recs.cyclingAdvice}
- Mask Protection: ${recs.maskAdvice}
- Indoor Ventilation: ${recs.ventilationAdvice}

POLLUTANTS (latest hourly concentration in µg/m³, EPA averaging basis, and 24h change):
- ${pollutantSummary}

LOCAL GRID / STATION POINTS (sorted cleanest first):
- ${stationsSummary}

NEXT ${forecastHorizonHours}H STATISTICAL RANDOM FOREST FORECAST (90% INTERVAL) (${params.prediction?.modelName ?? 'Custom Random Forest'}, ${params.prediction?.validationLabel ?? 'MAE unavailable'}; statistical estimates, not measurements; ${params.prediction?.confidenceMethod ?? 'N/A'}):
- ${forecastPoints}
- Forecast drivers: ${driverInsightsSummary}`;

  const recentConversation = params.history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');

  const prompt = recentConversation
    ? `Previous conversation:\n${recentConversation}\n\nUser's new question: ${params.message}`
    : params.message;

  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 700 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 1400 },
  ];
  let lastError: unknown = null;

  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('503 Request timed out waiting for Gemini model')), 15000)
      );
      const response = await Promise.race([
        ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: {
            systemInstruction,
            ...(attempt.thinkingLevel ? { thinkingConfig: { thinkingLevel: attempt.thinkingLevel } } : {}),
          },
        }),
        timeoutPromise,
      ]);

      const text = response.text?.trim();
      if (text) {
        return text;
      }
      lastError = new Error('The AI assistant returned an empty response.');
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('timed out');
      if (!isTransient) {
        break;
      }
    }
  }

  const rawMsg = lastError instanceof Error ? lastError.message : 'Unable to reach Gemini assistant.';
  let extractedMessage: string | null = null;
  try {
    const parsed = JSON.parse(rawMsg) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      extractedMessage = parsed.error.message;
    }
  } catch {
    // Non-JSON error message; fall through to rawMsg
  }
  throw new Error(extractedMessage || rawMsg);
}
