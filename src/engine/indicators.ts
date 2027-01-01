/** 简单移动平均，前 n-1 个位置为 null */
export function sma(xs: number[], n: number): (number | null)[] {
  let sum = 0;
  return xs.map((x, i) => {
    sum += x;
    if (i >= n) sum -= xs[i - n];
    return i >= n - 1 ? sum / n : null;
  });
}

export function ema(xs: number[], n: number): number[] {
  const k = 2 / (n + 1);
  let prev = xs[0] ?? 0;
  return xs.map((x) => (prev = x * k + prev * (1 - k)));
}

/** 国内软件口径：MACD 柱 = 2 × (DIF - DEA) */
export function macd(xs: number[]) {
  const fast = ema(xs, 12);
  const slow = ema(xs, 26);
  const dif = fast.map((v, i) => v - slow[i]);
  const dea = ema(dif, 9);
  return { dif, dea, hist: dif.map((v, i) => 2 * (v - dea[i])) };
}
