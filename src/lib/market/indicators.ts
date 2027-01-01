import type { ChartPoint } from "./yahoo";

export function sma(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  return slice.reduce((sum, value) => sum + value, 0) / period;
}

export function rsi(values: number[], period = 14): number | null {
  if (values.length <= period) return null;
  let gain = 0;
  let loss = 0;
  for (let i = values.length - period; i < values.length; i += 1) {
    const delta = values[i] - values[i - 1];
    if (delta >= 0) gain += delta;
    else loss -= delta;
  }
  if (loss === 0) return 100;
  const rs = gain / loss;
  return 100 - 100 / (1 + rs);
}

export function returns(values: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i - 1] === 0) continue;
    out.push(values[i] / values[i - 1] - 1);
  }
  return out;
}

export function volatility(values: number[], period = 20): number | null {
  const rets = returns(values).slice(-period);
  if (rets.length < 5) return null;
  const mean = rets.reduce((sum, value) => sum + value, 0) / rets.length;
  const variance = rets.reduce((sum, value) => sum + (value - mean) ** 2, 0) / rets.length;
  return Math.sqrt(variance) * Math.sqrt(252);
}

export function maxDrawdown(values: number[]): number | null {
  if (values.length < 2) return null;
  let peak = values[0];
  let maxDd = 0;
  for (const value of values) {
    peak = Math.max(peak, value);
    if (peak > 0) maxDd = Math.min(maxDd, value / peak - 1);
  }
  return maxDd;
}

export function periodReturn(values: number[], days: number): number | null {
  if (values.length <= days) return null;
  const start = values[values.length - 1 - days];
  const end = values[values.length - 1];
  if (!start) return null;
  return end / start - 1;
}

export function ytdReturn(points: ChartPoint[]): number | null {
  if (points.length < 2) return null;
  const year = new Date(points[points.length - 1].t * 1000).getUTCFullYear();
  const first = points.find((point) => new Date(point.t * 1000).getUTCFullYear() === year);
  const last = points[points.length - 1];
  if (!first || first.close === 0) return null;
  return last.close / first.close - 1;
}

export function beta(stock: number[], bench: number[]): number | null {
  const n = Math.min(stock.length, bench.length);
  if (n < 20) return null;
  const a = stock.slice(-n);
  const b = bench.slice(-n);
  const meanA = a.reduce((sum, value) => sum + value, 0) / n;
  const meanB = b.reduce((sum, value) => sum + value, 0) / n;
  let cov = 0;
  let varB = 0;
  for (let i = 0; i < n; i += 1) {
    cov += (a[i] - meanA) * (b[i] - meanB);
    varB += (b[i] - meanB) ** 2;
  }
  if (varB === 0) return null;
  return cov / varB;
}

export function closes(points: ChartPoint[]): number[] {
  return points.map((point) => point.close);
}

export function alignedReturns(a: ChartPoint[], b: ChartPoint[]): { stock: number[]; bench: number[] } {
  const map = new Map(b.map((point) => [point.t, point.close]));
  const stockPrices: number[] = [];
  const benchPrices: number[] = [];
  for (const point of a) {
    const bench = map.get(point.t);
    if (bench === undefined) continue;
    stockPrices.push(point.close);
    benchPrices.push(bench);
  }
  return { stock: returns(stockPrices), bench: returns(benchPrices) };
}
