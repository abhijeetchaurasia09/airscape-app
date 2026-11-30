import type { FeatureImportanceItem, PredictionPoint } from '../../src/types/aqi.ts';

export interface HourlyTrainingObservation {
  time: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedKmh: number | null;
}

export interface ForecastWeatherSlot {
  time: string;
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedKmh: number | null;
}

interface TreeNode {
  isLeaf: boolean;
  value?: number;
  featureIndex?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

const FEATURE_NAMES = [
  'lag1Aqi',
  'lag3Aqi',
  'lag6Aqi',
  'lag24Aqi',
  'hourSin',
  'hourCos',
  'pm25',
  'pm10',
  'no2',
  'temperature',
  'humidity',
  'windSpeed',
] as const;

const FEATURE_LABELS: Record<(typeof FEATURE_NAMES)[number], string> = {
  lag1Aqi: '1-Hour Lagged AQI',
  lag3Aqi: '3-Hour Lagged AQI',
  lag6Aqi: '6-Hour Lagged AQI',
  lag24Aqi: '24-Hour Diurnal Lag',
  hourSin: 'Time of Day (Sin)',
  hourCos: 'Time of Day (Cos)',
  pm25: 'PM2.5 Concentration',
  pm10: 'PM10 Concentration',
  no2: 'NO2 Concentration',
  temperature: 'Ambient Temperature',
  humidity: 'Relative Humidity',
  windSpeed: 'Wind Dispersion Speed',
};

// Seeded PRNG so model training is reproducible per dataset
function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function variance(values: number[]): number {
  if (values.length <= 1) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / values.length;
  let sq = 0;
  for (const v of values) sq += (v - mean) * (v - mean);
  return sq / values.length;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function buildDecisionTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  maxFeatures: number,
  rng: () => number,
  importanceAccum: number[]
): TreeNode {
  const targetValues = indices.map((i) => y[i]);
  const nodeMean = mean(targetValues);

  if (depth >= maxDepth || indices.length < minSamplesSplit || variance(targetValues) < 1e-4) {
    return { isLeaf: true, value: nodeMean };
  }

  const numFeatures = X[0].length;
  const featurePool = Array.from({ length: numFeatures }, (_, i) => i);
  for (let i = featurePool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [featurePool[i], featurePool[j]] = [featurePool[j], featurePool[i]];
  }
  const selectedFeatures = featurePool.slice(0, maxFeatures);

  const parentImpurity = variance(targetValues) * indices.length;
  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const fIdx of selectedFeatures) {
    // Evaluate up to 14 quantile candidate thresholds for speed & stability
    const colVals = indices.map((idx) => X[idx][fIdx]).sort((a, b) => a - b);
    const step = Math.max(1, Math.floor(colVals.length / 14));
    const candidates: number[] = [];
    for (let k = step; k < colVals.length; k += step) {
      if (colVals[k] !== colVals[k - 1]) {
        candidates.push((colVals[k] + colVals[k - 1]) / 2);
      }
    }

    for (const threshold of candidates) {
      const leftIdx: number[] = [];
      const rightIdx: number[] = [];
      for (const idx of indices) {
        if (X[idx][fIdx] <= threshold) leftIdx.push(idx);
        else rightIdx.push(idx);
      }
      if (leftIdx.length < 2 || rightIdx.length < 2) continue;

      const leftVar = variance(leftIdx.map((i) => y[i])) * leftIdx.length;
      const rightVar = variance(rightIdx.map((i) => y[i])) * rightIdx.length;
      const gain = parentImpurity - (leftVar + rightVar);

      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = fIdx;
        bestThreshold = threshold;
        bestLeft = leftIdx;
        bestRight = rightIdx;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 0) {
    return { isLeaf: true, value: nodeMean };
  }

  importanceAccum[bestFeature] += bestGain;

  return {
    isLeaf: false,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildDecisionTree(X, y, bestLeft, depth + 1, maxDepth, minSamplesSplit, maxFeatures, rng, importanceAccum),
    right: buildDecisionTree(X, y, bestRight, depth + 1, maxDepth, minSamplesSplit, maxFeatures, rng, importanceAccum),
  };
}

function predictTree(node: TreeNode, row: number[]): number {
  let curr = node;
  while (!curr.isLeaf) {
    if (row[curr.featureIndex!] <= curr.threshold!) {
      curr = curr.left!;
    } else {
      curr = curr.right!;
    }
  }
  return curr.value!;
}

export interface RandomForestForecastResult {
  available: boolean;
  reason?: string;
  trainingSamples: number;
  metrics: { rmse: number; mae: number; r2: number } | null;
  confidenceAvailable: boolean;
  confidenceMethod: string;
  points: PredictionPoint[];
  featureImportance: FeatureImportanceItem[];
}

export function trainAndPredict24hAqi(
  history: HourlyTrainingObservation[],
  futureWeather: ForecastWeatherSlot[]
): RandomForestForecastResult {
  // Filter valid hourly observations with AQI
  const valid = history.filter((h) => typeof h.aqi === 'number' && Number.isFinite(h.aqi));

  if (valid.length < 48) {
    return {
      available: false,
      reason: `Insufficient historical observations (${valid.length} hourly samples available; at least 48 hourly samples are required to train the Random Forest model).`,
      trainingSamples: valid.length,
      metrics: null,
      confidenceAvailable: false,
      confidenceMethod: 'Unavailable: insufficient historical training observations.',
      points: [],
      featureImportance: [],
    };
  }

  const X: number[][] = [];
  const y: number[] = [];

  for (let i = 24; i < valid.length; i++) {
    const curr = valid[i];
    const lag1 = valid[i - 1].aqi!;
    const lag3 = valid[i - 3].aqi!;
    const lag6 = valid[i - 6].aqi!;
    const lag24 = valid[i - 24].aqi!;
    const hour = new Date(curr.time).getUTCHours();
    const angle = (2 * Math.PI * hour) / 24;

    X.push([
      lag1,
      lag3,
      lag6,
      lag24,
      Math.sin(angle),
      Math.cos(angle),
      curr.pm25 ?? lag1 * 0.45,
      curr.pm10 ?? lag1 * 0.65,
      curr.no2 ?? 22,
      curr.temperatureC ?? 25,
      curr.humidityPct ?? 55,
      curr.windSpeedKmh ?? 8,
    ]);
    y.push(curr.aqi!);
  }

  if (X.length < 24) {
    return {
      available: false,
      reason: 'Insufficient continuous 24-hour lagged sequences to train a reliable forecasting model.',
      trainingSamples: valid.length,
      metrics: null,
      confidenceAvailable: false,
      confidenceMethod: 'Unavailable: insufficient continuous 24-hour lagged sequences.',
      points: [],
      featureImportance: [],
    };
  }

  // Chronological 80/20 split for honest out-of-sample validation metrics
  const splitIdx = Math.max(16, Math.floor(X.length * 0.8));
  const trainX = X.slice(0, splitIdx);
  const trainY = y.slice(0, splitIdx);
  const valX = X.slice(splitIdx);
  const valY = y.slice(splitIdx);

  const numTrees = 28;
  const maxDepth = 7;
  const minSamplesSplit = 5;
  const maxFeatures = Math.max(4, Math.ceil(FEATURE_NAMES.length * 0.5));
  const rng = createRng(42026);
  const importanceAccum = new Array(FEATURE_NAMES.length).fill(0);

  const trees: TreeNode[] = [];
  for (let t = 0; t < numTrees; t++) {
    const bootstrapIndices: number[] = [];
    for (let i = 0; i < trainX.length; i++) {
      bootstrapIndices.push(Math.floor(rng() * trainX.length));
    }
    trees.push(
      buildDecisionTree(
        trainX,
        trainY,
        bootstrapIndices,
        0,
        maxDepth,
        minSamplesSplit,
        maxFeatures,
        rng,
        importanceAccum
      )
    );
  }

  // Genuine chronological out-of-sample validation metrics (never evaluate on training rows)
  const hasValidHoldout = valX.length >= 12;
  let metrics: { rmse: number; mae: number; r2: number } | null = null;
  let conformalQ90: number | null = null;
  let confidenceAvailable = false;
  let confidenceMethod =
    'Confidence intervals withheld: fewer than 12 chronological out-of-sample validation hours available.';
  const horizonMultipliers = new Array<number>(24).fill(1);

  if (hasValidHoldout) {
    let sse = 0;
    let sae = 0;
    const evalMean = mean(valY);
    let sst = 0;
    const absResiduals: number[] = [];

    for (let i = 0; i < valX.length; i++) {
      const preds = trees.map((tree) => predictTree(tree, valX[i]));
      const pred = mean(preds);
      const err = valY[i] - pred;
      sse += err * err;
      sae += Math.abs(err);
      absResiduals.push(Math.abs(err));
      sst += (valY[i] - evalMean) * (valY[i] - evalMean);
    }

    const rmse = Math.round((Math.sqrt(sse / valX.length) + Number.EPSILON) * 10) / 10;
    const mae = Math.round((sae / valX.length + Number.EPSILON) * 10) / 10;
    const rawR2 = sst > 0 ? 1 - sse / sst : 0;
    const r2 = Math.round(Math.max(-1, Math.min(0.99, rawR2)) * 100) / 100;
    metrics = { rmse, mae, r2 };

    // Split-conformal 90th percentile of absolute out-of-sample residuals
    const sortedRes = [...absResiduals].sort((a, b) => a - b);
    const qIdx = Math.min(sortedRes.length - 1, Math.max(0, Math.ceil(0.9 * (sortedRes.length + 1)) - 1));
    conformalQ90 = sortedRes[qIdx];

    // Measure empirical recursive multi-step error growth on holdout when >= 24 validation hours exist
    if (valX.length >= 24) {
      const stepAbsErrors: number[][] = Array.from({ length: 24 }, () => []);
      const maxStart = Math.max(0, valX.length - 24);
      const valOffsetInValid = 24 + splitIdx;
      for (let s = 0; s <= maxStart; s++) {
        const baseIdx = valOffsetInValid + s;
        const simBuffer = valid.slice(Math.max(0, baseIdx - 24), baseIdx).map((r) => r.aqi!);
        if (simBuffer.length < 24) continue;
        let simPm25 = valid[baseIdx - 1]?.pm25 ?? simBuffer[simBuffer.length - 1] * 0.45;
        let simPm10 = valid[baseIdx - 1]?.pm10 ?? simBuffer[simBuffer.length - 1] * 0.65;

        for (let h = 0; h < 24; h++) {
          const targetObs = valid[baseIdx + h];
          if (!targetObs || targetObs.aqi === null) break;
          const len = simBuffer.length;
          const lag1 = simBuffer[len - 1];
          const lag3 = simBuffer[Math.max(0, len - 3)];
          const lag6 = simBuffer[Math.max(0, len - 6)];
          const lag24 = simBuffer[Math.max(0, len - 24)];
          const hr = new Date(targetObs.time).getUTCHours();
          const ang = (2 * Math.PI * hr) / 24;
          const row = [
            lag1,
            lag3,
            lag6,
            lag24,
            Math.sin(ang),
            Math.cos(ang),
            simPm25,
            simPm10,
            targetObs.no2 ?? 22,
            targetObs.temperatureC ?? 25,
            targetObs.humidityPct ?? 55,
            targetObs.windSpeedKmh ?? 8,
          ];
          const pMean = mean(trees.map((tree) => predictTree(tree, row)));
          stepAbsErrors[h].push(Math.abs(targetObs.aqi - pMean));
          simBuffer.push(pMean);
          const ratio = lag1 > 0 ? pMean / lag1 : 1;
          simPm25 = Math.max(1, simPm25 * (0.7 + 0.3 * ratio));
          simPm10 = Math.max(1, simPm10 * (0.7 + 0.3 * ratio));
        }
      }

      const step1Mean = stepAbsErrors[0].length > 0 ? Math.max(1, mean(stepAbsErrors[0])) : Math.max(1, mae);
      for (let h = 0; h < 24; h++) {
        if (stepAbsErrors[h].length > 0) {
          const ratio = mean(stepAbsErrors[h]) / step1Mean;
          horizonMultipliers[h] = Math.max(1, Math.min(2.5, ratio));
        } else {
          horizonMultipliers[h] = Math.min(2.2, Math.sqrt(1 + h / 12));
        }
      }
      confidenceMethod = `Split-conformal 90% interval from ${valX.length} chronological holdout hours with empirical multi-step error scaling.`;
    } else {
      for (let h = 0; h < 24; h++) {
        horizonMultipliers[h] = Math.min(2.0, Math.sqrt(1 + h / 12));
      }
      confidenceMethod = `Split-conformal 90% interval from ${valX.length} chronological holdout hours (conservative √h horizon scaling).`;
    }
    confidenceAvailable = conformalQ90 !== null && Number.isFinite(conformalQ90);
  }

  // Refit final production forest on 100% of available training samples for forward 24h forecast
  const fullTrees: TreeNode[] = [];
  const fullImportance = new Array(FEATURE_NAMES.length).fill(0);
  for (let t = 0; t < numTrees; t++) {
    const bootstrapIndices: number[] = [];
    for (let i = 0; i < X.length; i++) {
      bootstrapIndices.push(Math.floor(rng() * X.length));
    }
    fullTrees.push(
      buildDecisionTree(
        X,
        y,
        bootstrapIndices,
        0,
        maxDepth,
        minSamplesSplit,
        maxFeatures,
        rng,
        fullImportance
      )
    );
  }

  const totalImp = fullImportance.reduce((acc, v) => acc + v, 0) || 1;
  const featureImportance: FeatureImportanceItem[] = FEATURE_NAMES.map((key, idx) => ({
    feature: key,
    label: FEATURE_LABELS[key],
    importance: Math.round((fullImportance[idx] / totalImp) * 1000) / 10,
  }))
    .sort((a, b) => b.importance - a.importance)
    .slice(0, 7);

  // Build chart points: last 24h observed + next 24h predicted
  const recentObserved = valid.slice(-24);
  const points: PredictionPoint[] = recentObserved.map((obs) => {
    const dt = new Date(obs.time);
    return {
      time: obs.time,
      label:
        dt.toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          timeZone: 'Asia/Kolkata',
        }) + ' IST',
      observedAqi: Math.round(obs.aqi!),
      predictedAqi: null,
      lowerBound: null,
      upperBound: null,
      temperatureC: obs.temperatureC,
      windSpeedKmh: obs.windSpeedKmh,
      isEstimate: false,
    };
  });

  // Connect last observed point smoothly to forecast line
  const lastObs = recentObserved[recentObserved.length - 1];
  const aqiBuffer = recentObserved.map((r) => r.aqi!);
  let lastPm25 = lastObs.pm25 ?? lastObs.aqi! * 0.45;
  let lastPm10 = lastObs.pm10 ?? lastObs.aqi! * 0.65;
  const lastNo2 = lastObs.no2 ?? 22;

  for (let step = 0; step < 24; step++) {
    const slot = futureWeather[step];
    const targetTime = slot
      ? new Date(slot.time)
      : new Date(new Date(lastObs.time).getTime() + (step + 1) * 3600_000);
    const hour = targetTime.getUTCHours();
    const angle = (2 * Math.PI * hour) / 24;

    const len = aqiBuffer.length;
    const lag1 = aqiBuffer[len - 1];
    const lag3 = aqiBuffer[Math.max(0, len - 3)];
    const lag6 = aqiBuffer[Math.max(0, len - 6)];
    const lag24 = aqiBuffer[Math.max(0, len - 24)];

    const featureRow = [
      lag1,
      lag3,
      lag6,
      lag24,
      Math.sin(angle),
      Math.cos(angle),
      lastPm25,
      lastPm10,
      lastNo2,
      slot?.temperatureC ?? lastObs.temperatureC ?? 25,
      slot?.humidityPct ?? lastObs.humidityPct ?? 55,
      slot?.windSpeedKmh ?? lastObs.windSpeedKmh ?? 8,
    ];

    const treePredictions = fullTrees.map((tree) => predictTree(tree, featureRow));
    const predMean = mean(treePredictions);
    const clampedMean = Math.max(5, Math.min(500, Math.round(predMean)));

    let lower: number | null = null;
    let upper: number | null = null;
    if (confidenceAvailable && conformalQ90 !== null) {
      const margin = Math.max(2, Math.round(conformalQ90 * horizonMultipliers[step]));
      lower = Math.max(0, clampedMean - margin);
      upper = Math.min(500, clampedMean + margin);
    }

    aqiBuffer.push(clampedMean);
    const ratio = lag1 > 0 ? clampedMean / lag1 : 1;
    lastPm25 = Math.max(1, lastPm25 * (0.7 + 0.3 * ratio));
    lastPm10 = Math.max(1, lastPm10 * (0.7 + 0.3 * ratio));

    points.push({
      time: slot?.time ?? targetTime.toISOString(),
      label:
        targetTime.toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          timeZone: 'Asia/Kolkata',
        }) + ' IST',
      observedAqi: null,
      predictedAqi: clampedMean,
      lowerBound: lower,
      upperBound: upper,
      temperatureC: slot?.temperatureC ?? null,
      windSpeedKmh: slot?.windSpeedKmh ?? null,
      isEstimate: true,
    });
  }

  return {
    available: true,
    trainingSamples: valid.length,
    metrics,
    confidenceAvailable,
    confidenceMethod,
    points,
    featureImportance,
  };
}
