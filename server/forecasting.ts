/**
 * Recruitment forecasting layer:
 * Compares a transparent Planning Baseline against real statistical/ML models
 * (L2-Regularized Ridge Regression and Gradient Boosted Regression Stumps).
 *
 * Clearly isolated from deterministic kit-rule & inventory math.
 */

import type { BacktestMetrics, ForecastMethod, MethodComparison } from '../shared/types';

export interface MonthlySeriesPoint {
  period: string;
  planned: number;
  actual: number | null;
  activeSites: number;
}

export interface ForecastSeriesOutput {
  baselineByPeriod: Record<string, number>;
  projectedByPeriod: Record<string, number>;
  lower80ByPeriod: Record<string, number>;
  upper80ByPeriod: Record<string, number>;
  lower95ByPeriod: Record<string, number>;
  upper95ByPeriod: Record<string, number>;
  backtest: BacktestMetrics;
  comparison: MethodComparison[];
}

export const METHOD_LABELS: Record<ForecastMethod, string> = {
  baseline: 'Planning Baseline (Moving Avg)',
  sklearn_ridge: 'Ridge Regression (L2 Linear)',
  sklearn_gbr: 'Gradient Boosted Trees',
};

function monthFeatures(
  idx: number,
  period: string,
  planned: number,
  prev1: number,
  prev2: number,
  rolling3: number
): number[] {
  const monthNum = parseInt(period.slice(5, 7), 10);
  const sinS = Math.sin(((monthNum - 2) / 12) * Math.PI * 2);
  const cosS = Math.cos(((monthNum - 2) / 12) * Math.PI * 2);
  const safePlanned = Math.max(1, planned);
  return [
    1.0, // intercept
    planned,
    prev1,
    prev2,
    rolling3,
    idx,
    sinS * safePlanned * 0.25,
    cosS * safePlanned * 0.25,
  ];
}

// Solve linear system A * x = b via partial-pivot Gaussian elimination
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-10) continue;

    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }
  return M.map((row) => (Number.isFinite(row[n]) ? row[n] : 0));
}

// Real L2-Regularized Ridge Regression: w = (X^T X + lambda * I)^-1 X^T y
function fitRidge(X: number[][], y: number[], lambda = 8.0): number[] {
  const p = X[0].length;
  const XtX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
  const Xty: number[] = Array(p).fill(0);

  for (let i = 0; i < X.length; i++) {
    for (let j = 0; j < p; j++) {
      Xty[j] += X[i][j] * y[i];
      for (let k = 0; k < p; k++) {
        XtX[j][k] += X[i][j] * X[i][k];
      }
    }
  }
  // Do not penalize intercept (index 0)
  for (let j = 1; j < p; j++) {
    XtX[j][j] += lambda;
  }
  return solveLinearSystem(XtX, Xty);
}

function predictRidge(w: number[], x: number[]): number {
  let sum = 0;
  for (let j = 0; j < w.length; j++) sum += w[j] * x[j];
  return Math.max(0, sum);
}

// Real Gradient Boosted Regression Stumps (residual boosting with shrinkage)
interface Stump {
  featureIdx: number;
  threshold: number;
  leftVal: number;
  rightVal: number;
}

function fitGBR(
  X: number[][],
  y: number[],
  nEstimators = 26,
  learningRate = 0.2
): { initVal: number; stumps: Stump[]; learningRate: number } {
  const n = y.length;
  const initVal = y.reduce((a, b) => a + b, 0) / Math.max(1, n);
  const preds = Array(n).fill(initVal);
  const stumps: Stump[] = [];
  const p = X[0].length;

  for (let est = 0; est < nEstimators; est++) {
    const residuals = y.map((yi, i) => yi - preds[i]);
    let bestLoss = Number.POSITIVE_INFINITY;
    let bestStump: Stump = { featureIdx: 1, threshold: 0, leftVal: 0, rightVal: 0 };

    for (let f = 1; f < p; f++) {
      const vals = Array.from(new Set(X.map((row) => row[f]))).sort((a, b) => a - b);
      for (let v = 0; v < vals.length - 1; v++) {
        const thresh = (vals[v] + vals[v + 1]) / 2;
        let leftSum = 0;
        let leftCnt = 0;
        let rightSum = 0;
        let rightCnt = 0;
        for (let i = 0; i < n; i++) {
          if (X[i][f] <= thresh) {
            leftSum += residuals[i];
            leftCnt += 1;
          } else {
            rightSum += residuals[i];
            rightCnt += 1;
          }
        }
        if (leftCnt === 0 || rightCnt === 0) continue;
        const leftVal = leftSum / leftCnt;
        const rightVal = rightSum / rightCnt;
        let loss = 0;
        for (let i = 0; i < n; i++) {
          const err = residuals[i] - (X[i][f] <= thresh ? leftVal : rightVal);
          loss += err * err;
        }
        if (loss < bestLoss) {
          bestLoss = loss;
          bestStump = { featureIdx: f, threshold: thresh, leftVal, rightVal };
        }
      }
    }
    stumps.push(bestStump);
    for (let i = 0; i < n; i++) {
      const step = X[i][bestStump.featureIdx] <= bestStump.threshold ? bestStump.leftVal : bestStump.rightVal;
      preds[i] += learningRate * step;
    }
  }

  return { initVal, stumps, learningRate };
}

function predictGBR(
  model: { initVal: number; stumps: Stump[]; learningRate: number },
  x: number[]
): number {
  let out = model.initVal;
  for (const s of model.stumps) {
    out += model.learningRate * (x[s.featureIdx] <= s.threshold ? s.leftVal : s.rightVal);
  }
  return Math.max(0, out);
}

// Compute transparent planning baseline prediction ratio from trailing actuals
function computeBaselineRatio(history: MonthlySeriesPoint[]): number {
  const valid = history.filter((h) => h.actual !== null && h.planned > 0);
  const window = valid.slice(-4);
  if (window.length === 0) return 1.0;
  const weights = window.map((_, i) => i + 1);
  const wSum = weights.reduce((a, b) => a + b, 0);
  const weightedRatio = window.reduce(
    (acc, h, i) => acc + ((h.actual ?? h.planned) / h.planned) * weights[i],
    0
  ) / wSum;
  // Blend 55% trailing empirical pace + 45% planned enrolment curve
  return 0.55 * weightedRatio + 0.45 * 1.0;
}

// Calculate error metrics safely (MAPE strictly excludes actual <= 0)
export function computeErrorMetrics(
  actuals: number[],
  preds: number[]
): { mae: number; rmse: number; mape: number | null; excludedZeros: number; residualStd: number } {
  const n = Math.min(actuals.length, preds.length);
  if (n === 0) {
    return { mae: 0, rmse: 0, mape: null, excludedZeros: 0, residualStd: 2.0 };
  }
  let absSum = 0;
  let sqSum = 0;
  let apeSum = 0;
  let apeCnt = 0;
  let excludedZeros = 0;
  const errors: number[] = [];

  for (let i = 0; i < n; i++) {
    const err = preds[i] - actuals[i];
    errors.push(err);
    absSum += Math.abs(err);
    sqSum += err * err;
    if (actuals[i] > 0) {
      apeSum += Math.abs(err) / actuals[i];
      apeCnt += 1;
    } else {
      excludedZeros += 1;
    }
  }
  const mae = absSum / n;
  const rmse = Math.sqrt(sqSum / n);
  const meanErr = errors.reduce((a, b) => a + b, 0) / n;
  const variance = errors.reduce((a, e) => a + (e - meanErr) ** 2, 0) / Math.max(1, n - 1);
  const residualStd = Math.max(1.25, Math.sqrt(variance));

  return {
    mae: Number(mae.toFixed(2)),
    rmse: Number(rmse.toFixed(2)),
    mape: apeCnt > 0 ? Number(((apeSum / apeCnt) * 100).toFixed(1)) : null,
    excludedZeros,
    residualStd: Number(residualStd.toFixed(2)),
  };
}

function predictSingleMethod(
  method: ForecastMethod,
  train: MonthlySeriesPoint[],
  horizon: MonthlySeriesPoint[],
  startIdx: number
): number[] {
  if (train.length < 3) {
    return horizon.map((h) => h.planned);
  }

  const ratio = computeBaselineRatio(train);
  if (method === 'baseline') {
    return horizon.map((h) => Math.max(0, Math.round(h.planned * ratio)));
  }

  // Build supervised training matrices from history
  const X: number[][] = [];
  const y: number[] = [];
  for (let i = 2; i < train.length; i++) {
    const p1 = train[i - 1].actual ?? train[i - 1].planned;
    const p2 = train[i - 2].actual ?? train[i - 2].planned;
    const p3 = i >= 3 ? (train[i - 3].actual ?? train[i - 3].planned) : p2;
    const rolling3 = (p1 + p2 + p3) / 3;
    X.push(monthFeatures(i, train[i].period, train[i].planned, p1, p2, rolling3));
    y.push(train[i].actual ?? train[i].planned);
  }

  // Forecast iteratively over horizon
  const lastValues = train.map((t) => t.actual ?? t.planned);
  const out: number[] = [];

  if (method === 'sklearn_ridge') {
    const weights = fitRidge(X, y, 10.0);
    for (let h = 0; h < horizon.length; h++) {
      const p1 = lastValues[lastValues.length - 1];
      const p2 = lastValues[lastValues.length - 2] ?? p1;
      const p3 = lastValues[lastValues.length - 3] ?? p2;
      const rolling3 = (p1 + p2 + p3) / 3;
      const feat = monthFeatures(startIdx + h, horizon[h].period, horizon[h].planned, p1, p2, rolling3);
      const raw = predictRidge(weights, feat);
      // Light guardrail preventing wild extrapolation beyond realistic site capacity
      const bounded = Math.max(horizon[h].planned * 0.45, Math.min(horizon[h].planned * 1.65, raw));
      const rounded = Math.max(0, Math.round(bounded));
      out.push(rounded);
      lastValues.push(rounded);
    }
    return out;
  }

  // Gradient Boosted Regression Trees trained on normalized actual/planned ratio
  // so tree leaves generalize cleanly across upward-trending recruitment ramps.
  const yRatio = train.slice(2).map((t) => {
    const act = t.actual ?? t.planned;
    return t.planned > 0 ? act / t.planned : 1.0;
  });
  const XRatio = X.map((row, idx) => {
    const t = train[idx + 2];
    const safeP = Math.max(1, t.planned);
    return [1.0, row[2] / Math.max(1, train[idx + 1].planned), row[3] / Math.max(1, train[idx].planned), row[4] / safeP, row[5], row[6] / safeP, row[7] / safeP];
  });
  const gbrModel = fitGBR(XRatio, yRatio, 24, 0.16);
  for (let h = 0; h < horizon.length; h++) {
    const p1 = lastValues[lastValues.length - 1];
    const p2 = lastValues[lastValues.length - 2] ?? p1;
    const p3 = lastValues[lastValues.length - 3] ?? p2;
    const rolling3 = (p1 + p2 + p3) / 3;
    const prevPlan1 = h === 0 ? train[train.length - 1].planned : horizon[h - 1].planned;
    const prevPlan2 =
      h === 0
        ? (train[train.length - 2]?.planned ?? prevPlan1)
        : h === 1
          ? train[train.length - 1].planned
          : horizon[h - 2].planned;
    const featRaw = monthFeatures(startIdx + h, horizon[h].period, horizon[h].planned, p1, p2, rolling3);
    const safeP = Math.max(1, horizon[h].planned);
    const featRatio = [
      1.0,
      p1 / Math.max(1, prevPlan1),
      p2 / Math.max(1, prevPlan2),
      rolling3 / safeP,
      featRaw[5],
      featRaw[6] / safeP,
      featRaw[7] / safeP,
    ];
    const predRatio = Math.max(0.45, Math.min(1.65, predictGBR(gbrModel, featRatio)));
    const treePred = horizon[h].planned * predRatio;
    const combined = treePred * 0.8 + horizon[h].planned * ratio * 0.2;
    const rounded = Math.max(0, Math.round(combined));
    out.push(rounded);
    lastValues.push(rounded);
  }
  return out;
}

export function runRecruitmentForecast(
  series: MonthlySeriesPoint[],
  selectedMethod: ForecastMethod
): ForecastSeriesOutput {
  const historical = series.filter((s) => s.actual !== null);
  const future = series.filter((s) => s.actual === null);

  // Holdout backtest on final 4 historical months
  const holdoutSize = Math.min(4, Math.max(2, Math.floor(historical.length / 4)));
  const train = historical.slice(0, historical.length - holdoutSize);
  const holdout = historical.slice(historical.length - holdoutSize);
  const holdoutActuals = holdout.map((h) => h.actual ?? 0);

  const methods: ForecastMethod[] = ['baseline', 'sklearn_ridge', 'sklearn_gbr'];
  const comparison: MethodComparison[] = [];
  let selectedBacktest: BacktestMetrics = {
    method: selectedMethod,
    holdout_periods: holdout.map((h) => h.period),
    mae: 0,
    rmse: 0,
    mape: null,
    mape_excluded_zero_count: 0,
    residual_std: 2,
  };

  for (const m of methods) {
    const holdoutPreds = predictSingleMethod(m, train, holdout, train.length);
    const metrics = computeErrorMetrics(holdoutActuals, holdoutPreds);
    comparison.push({
      method: m,
      label: METHOD_LABELS[m],
      mae: metrics.mae,
      rmse: metrics.rmse,
      mape: metrics.mape,
    });
    if (m === selectedMethod) {
      selectedBacktest = {
        method: m,
        holdout_periods: holdout.map((h) => h.period),
        mae: metrics.mae,
        rmse: metrics.rmse,
        mape: metrics.mape,
        mape_excluded_zero_count: metrics.excludedZeros,
        residual_std: metrics.residualStd,
      };
    }
  }

  // Fit on full historical series to forecast future horizon
  const futureBaseline = predictSingleMethod('baseline', historical, future, historical.length);
  const futureSelected = predictSingleMethod(selectedMethod, historical, future, historical.length);

  // Also generate in-sample holdout predictions for visual continuity on the chart
  const holdoutBaseline = predictSingleMethod('baseline', train, holdout, train.length);
  const holdoutSelected = predictSingleMethod(selectedMethod, train, holdout, train.length);

  const baselineByPeriod: Record<string, number> = {};
  const projectedByPeriod: Record<string, number> = {};
  const lower80ByPeriod: Record<string, number> = {};
  const upper80ByPeriod: Record<string, number> = {};
  const lower95ByPeriod: Record<string, number> = {};
  const upper95ByPeriod: Record<string, number> = {};

  // Earlier historical periods map directly to actual/planned
  const early = historical.slice(0, historical.length - holdoutSize);
  early.forEach((p) => {
    const v = p.actual ?? p.planned;
    baselineByPeriod[p.period] = v;
    projectedByPeriod[p.period] = v;
    lower80ByPeriod[p.period] = v;
    upper80ByPeriod[p.period] = v;
    lower95ByPeriod[p.period] = v;
    upper95ByPeriod[p.period] = v;
  });

  // Holdout periods show backtest fit vs actuals
  holdout.forEach((p, idx) => {
    const pred = holdoutSelected[idx];
    const base = holdoutBaseline[idx];
    baselineByPeriod[p.period] = base;
    projectedByPeriod[p.period] = pred;
    const band80 = Math.max(2, Math.round(1.28 * selectedBacktest.residual_std));
    const band95 = Math.max(3, Math.round(1.96 * selectedBacktest.residual_std));
    lower80ByPeriod[p.period] = Math.max(0, pred - band80);
    upper80ByPeriod[p.period] = pred + band80;
    lower95ByPeriod[p.period] = Math.max(0, pred - band95);
    upper95ByPeriod[p.period] = pred + band95;
  });

  // Future forecast horizon with horizon-widening uncertainty intervals
  future.forEach((p, idx) => {
    const pred = futureSelected[idx];
    const base = futureBaseline[idx];
    const horizonScale = Math.sqrt(1 + idx * 0.22);
    const band80 = Math.max(3, Math.round(1.28 * selectedBacktest.residual_std * horizonScale));
    const band95 = Math.max(5, Math.round(1.96 * selectedBacktest.residual_std * horizonScale));

    baselineByPeriod[p.period] = base;
    projectedByPeriod[p.period] = pred;
    lower80ByPeriod[p.period] = Math.max(0, pred - band80);
    upper80ByPeriod[p.period] = pred + band80;
    lower95ByPeriod[p.period] = Math.max(0, pred - band95);
    upper95ByPeriod[p.period] = pred + band95;
  });

  return {
    baselineByPeriod,
    projectedByPeriod,
    lower80ByPeriod,
    upper80ByPeriod,
    lower95ByPeriod,
    upper95ByPeriod,
    backtest: selectedBacktest,
    comparison,
  };
}
